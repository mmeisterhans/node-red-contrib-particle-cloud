'use strict';

const Api = require('./api');
const helpers = require('./helpers');

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const isConfigured = (value) => value !== undefined && value !== null && value !== '';
const isDefined = (value) => value !== undefined && value !== null;
const isRequiredValue = (value) => isDefined(value) && (typeof value !== 'string' || value.trim() !== '');
const getPath = (object, path) => path.split('.').reduce((value, key) => {
	return value === undefined || value === null ? undefined : value[key];
}, object);

class ParticleBaseNode {
	constructor({ self, node, RED, properties, functionName, functionArguments, mandatoryArguments, validValues, onAPIResponse, onAPIError, inputProperties, runOnLoad, success, error, info }) {
		this.self = self;
		this.node = node;
		this.RED = RED;
		this.message = null;
		this.variables = {};
		this.functionName = functionName;
		this.functionArguments = functionArguments;
		this.mandatoryArguments = mandatoryArguments;
		this.validValues = validValues || {};
		this.inputProperties = inputProperties;
		this.onAPIResponse = onAPIResponse;
		this.onAPIError = onAPIError;
		this.runOnLoad = runOnLoad || node.runOnLoad;
		this.success = success || node.success;
		this.error = error;
		this.info = info || {};
		this.closed = false;

		properties.forEach(field => {
			this.variables[field] = node[field];
		});

		this.auth = this.RED.nodes.getNode(node.auth);

		if (this.auth) {
			this.api = typeof this.auth.getApi === 'function' ? this.auth.getApi() : new Api(this.auth);
		} else if (node.testAuth) {
			this.api = new Api(node.testAuth);
		}

		this.run();
	}

	hasMandatoryArguments(args = [], params = {}, variables = {}) {
		let ok = true;

		args.forEach(arg => {
			const descriptor = typeof arg === 'string' ? { key: arg } : arg;
			const required = !descriptor.when || descriptor.when(variables);

			if (required && !isRequiredValue(params[descriptor.key])) {
				ok = false;
				this.self.error(`Missing the ${descriptor.label || descriptor.key} parameter`);
			}
		});

		return ok;
	}

	hasValidValues(variables = {}) {
		let ok = true;

		Object.entries(this.validValues).forEach(([field, values]) => {
			if (!values.includes(variables[field])) {
				ok = false;
				this.self.error(`Invalid ${field} parameter`);
			}
		});

		return ok;
	}

	parametersFromVariables(variables, functionArguments) {
		const params = {};

		functionArguments.forEach(argument => {
			let value;

			if (hasOwn(argument, 'defaultValue')) {
				value = argument.defaultValue;
			}

			if (argument.value && isDefined(variables[argument.value])) {
				value = variables[argument.value];
			}

			if (typeof argument.customValue === 'function') {
				value = argument.customValue(variables);
			}

			if (argument.format === 'object' && isConfigured(value) && typeof value !== 'object') {
				try {
					value = JSON.parse(value);

					if (value === null || typeof value !== 'object') {
						throw new TypeError('Value is not a JSON object');
					}
				} catch (error) {
					if (this.error && this.error.onConfig) {
						this.self.error(this.error.onConfig);
					}

					const field = argument.value || argument.key;
					throw new TypeError(`Invalid ${field}: expected a JSON object`, { cause: error });
				}
			}

			if (argument.prefix && isRequiredValue(value)) {
				value = `${argument.prefix}${value}`;
			}

			params[argument.key] = value;
		});

		return params;
	}

	successStatus(message = 'OK') {
		return helpers.onSuccess({ status: this.self.status.bind(this.self), message });
	}

	errorStatus(message = 'NOT OK') {
		return helpers.onError({ status: this.self.status.bind(this.self), message });
	}

	infoStatus(message = 'processing') {
		return helpers.onInfo({ status: this.self.status.bind(this.self), message });
	}

	hideStatus() {
		return helpers.resetStatus({ status: this.self.status.bind(this.self), timeout: 0 });
	}

	async makeAPIRequest(variables, message = null, send = this.self.send.bind(this.self)) {
		if (!this.hasValidValues(variables)) {
			return null;
		}

		const parameters = this.parametersFromVariables(variables, this.functionArguments);

		const hasMandatoryArguments = this.hasMandatoryArguments(this.mandatoryArguments, parameters, variables);

		if (!hasMandatoryArguments) {
			return null;
		}

		this.infoStatus(this.info.status);

		try {
			const result = await this.api[this.functionName](parameters);
			this.hideStatus();
			if (result && typeof result.stop === 'function') {
				if (this.closed) {
					await result.stop();
					return false;
				}

				this.resource = result;
			}

			if (this.closed) {
				return false;
			}

			if (this.success && this.success.status) {
				this.successStatus(this.success.status);
			}

			if (this.onAPIResponse) {
				return this.onAPIResponse(variables, message, result);
			}

			if (this.success && this.success.fields) {
				const output = message || {};

				this.success.fields.forEach(field => {
					if (field.path) {
						output[field.key] = getPath(result, field.path);
					} else if (field.value) {
						output[field.key] = variables[field.value];
					} else if (field.key === 'payload') {
						output.payload = result;
					}
				});

				send(output);
			}

			return true;
		} catch (error) {
			this.hideStatus();

			if (this.error && this.error.status) {
				this.errorStatus(this.error.status);
			}

			if (this.onAPIError) {
				this.onAPIError(error);
			}

			throw error;
		}
	}

	async onClose(removed, done) {
		if (typeof removed === 'function') {
			done = removed;
		}

		this.closed = true;

		try {
			if (this.resource && typeof this.resource.stop === 'function') {
				await this.resource.stop();
			}

			if (typeof done === 'function') {
				done();
			}
		} catch (error) {
			if (typeof done === 'function') {
				done(error);
			}
		}
	}

	mergePropertiesFromMsg(variables, inputProperties, msg) {
		const merged = Object.assign({}, variables);
		const data = msg;

		if (data) {
			inputProperties.forEach(field => {
				if (hasOwn(data, field) && !isConfigured(merged[field])) {
					merged[field] = data[field];
				}
			});
		}

		return merged;
	}

	async onInput(msg, send, done) {
		const output = typeof send === 'function' ? send : this.self.send.bind(this.self);
		const complete = typeof done === 'function'
			? done
			: (error) => {
				if (error) {
					this.self.error(error, msg);
				}
			};

		try {
			await this.ready;
			const variables = this.mergePropertiesFromMsg(this.variables, this.inputProperties, msg);
			await this.makeAPIRequest(variables, msg, output);
			complete();
		} catch (error) {
			const message = this.error && this.error.onRuntime
				? `${this.error.onRuntime} (${error.message || error})`
				: error.message || String(error);
			const nodeError = new Error(message, { cause: error });
			if (error && error.statusCode !== undefined) {
				nodeError.statusCode = error.statusCode;
			}
			if (error && error.body !== undefined) {
				nodeError.body = error.body;
			}
			complete(nodeError);
		}
	}

	run() {
		if (!this.api) {
			return null;
		}

		this.self.on('input', this.onInput.bind(this));
		this.self.on('close', this.onClose.bind(this));
		this.ready = this.api.login();

		if (this.runOnLoad) {
			this.ready
				.then(() => this.makeAPIRequest(this.variables))
				.catch((error) => this.self.error(error));
		} else {
			this.ready.catch(() => {});
		}
	}
}

module.exports = ParticleBaseNode;
