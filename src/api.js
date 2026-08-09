'use strict';

const Particle = require('particle-api-js');

const PARTICLE_API_ORIGIN = 'https://api.particle.io';
const TEXT_MEDIA_TYPES = new Set([
	'application/csv',
	'application/xml',
	'application/x-ndjson'
]);

const serializeParticleString = (value, label) => {
	if (value === undefined || typeof value === 'string') {
		return value;
	}

	if (value !== null && typeof value === 'object') {
		try {
			const serialized = JSON.stringify(value);
			if (serialized === undefined) {
				throw new TypeError('JSON serialization returned undefined');
			}

			return serialized;
		} catch (error) {
			throw new TypeError(`Unable to serialize ${label} as JSON: ${error.message}`, { cause: error });
		}
	}

	return String(value);
};

const serializeRequestBody = (value) => {
	if (value === undefined) {
		return { body: undefined, contentType: undefined };
	}
	if (typeof value === 'string') {
		return { body: value, contentType: 'text/plain;charset=UTF-8' };
	}
	if (value === null || Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) {
		try {
			const body = JSON.stringify(value);
			if (body === undefined) {
				throw new TypeError('JSON serialization returned undefined');
			}

			return { body, contentType: 'application/json' };
		} catch (error) {
			throw new TypeError(`Unable to serialize Particle API request body as JSON: ${error.message}`, { cause: error });
		}
	}

	throw new TypeError('Particle API request body must be a string, object, or array');
};

const responseMediaType = (response) => (response.headers.get('content-type') || '').split(';', 1)[0].trim().toLowerCase();

const isJsonMediaType = (mediaType) => mediaType === 'application/json' || mediaType.endsWith('+json');
const isTextMediaType = (mediaType) => !mediaType || mediaType.startsWith('text/') || TEXT_MEDIA_TYPES.has(mediaType);

module.exports = class Api {
	/**
	 * API wrapper constructor
	 *
	 * @param {ParticleConfigNode} auth
	 * @param {Console} logger
	 */
	constructor(auth, logger=console) {
		this._auth = auth;
		this._logger = logger;
		this._defaultExpiresIn = 2147483647;
		this._authType = auth.authType || (auth.accessToken ? 'accessToken' : 'oauthClient');
		this._accessToken = this._authType === 'accessToken' ? auth.accessToken : null;
		this._ownsAccessToken = false;
		this._loginPromise = null;
		this._refreshPromise = null;
		this._subscriptions = new Set();
		this._random = Math.random;
		this._fetch = globalThis.fetch;
		this._closed = false;
		this._init();
	}

	/**
	 * Login using the client credentials, store the access token
	 * and set up token refresh before it expires
	 *
	 * @returns {Promise} Login promise
	 */
	login() {
		if (this._authType === 'accessToken') {
			return this._accessToken && String(this._accessToken).trim()
				? Promise.resolve(this._accessToken)
				: Promise.reject(new Error('Particle access token is required'));
		}

		if (this._authType !== 'oauthClient') {
			return Promise.reject(new Error(`Unsupported Particle authentication type: ${this._authType}`));
		}

		if (!this._auth.clientId || !String(this._auth.clientId).trim()) {
			return Promise.reject(new Error('Particle OAuth client ID is required'));
		}

		if (!this._auth.clientSecret || !String(this._auth.clientSecret).trim()) {
			return Promise.reject(new Error('Particle OAuth client secret is required'));
		}

		if (this._loginPromise) {
			return this._loginPromise;
		}

		this._loginPromise = this._particle.loginAsClientOwner({}).then((res) => {
			this._logger.log('Authenticated with Particle');
			this._accessToken = res.body.access_token;
			this._ownsAccessToken = true;
			// Reauthenticate before the token expires
			// There is res.body.expires_in property but
			// as setTimeout is using 32 bit int the maximum
			// we can set is 2147483647 (~24 days)
			const expiresInMs = Number(res.body.expires_in) * 1000;
			const safetyMargin = Math.min(60000, expiresInMs * 0.1);
			const expiresIn = Number.isFinite(expiresInMs) && expiresInMs > 0
				? Math.min(this._defaultExpiresIn, expiresInMs - safetyMargin)
				: this._defaultExpiresIn;
			this._expirationTimer = setTimeout(
				this._reauthenticate.bind(this),
				expiresIn
			);

			return this._accessToken;
		}).catch((error) => {
			this._loginPromise = null;
			throw error;
		});

		return this._loginPromise;
	}

	/**
	 * Get the EventStream and subscribe to the 'event' event
	 * with onEvent callback
	 *
	 * @param {Function} onEvent
	 * @param {String} options.deviceId
	 * @param {String} options.name
	 * @param {String} options.product
	 * @returns {Promise} Resolves when adding listener succeeded
	 */
	async listenToEventStream({ onEvent, deviceId, name, product }) {
		const subscription = {
			onEvent,
			options: { deviceId, name, product },
			stream: null,
			reconnectTimer: null,
			reconnectAttempts: 0,
			stopped: false
		};
		const handle = {
			stop: () => this._stopSubscription(subscription)
		};

		this._subscriptions.add(subscription);

		try {
			await this._connectSubscription(subscription);
			return handle;
		} catch (error) {
			await this._stopSubscription(subscription);
			throw error;
		}
	}

	/**
	 * Publish a Particle event
	 *
	 * @param {Object} params Event params
	 * @param {String} params.name Event name
	 * @param {String} params.data Event data
	 * @param {String} params.product Event for this product ID or slug
	 * @param {Boolean} params.isPrivate Should the event be publicly available?
	 * @returns {Promise} Resolves when event has been published
	 */
	publishEvent(params) {
		const options = Object.assign({}, params);
		options.data = serializeParticleString(options.data, 'event data');

		return this._call(() => this._particle.publishEvent(Object.assign({
			auth: this._accessToken
		}, options)));
	}

	/**
	 * Get the value of a device variable
	 * @param  {Object} params Options for this API call
	 * @param  {String} params.deviceId Device ID or Name
	 * @param  {String} params.name     Variable name
	 * @param  {String} [params.product] Device in this product ID or slug
	 * @param  {String} params.auth     Access Token
	 * @return {Promise} Resolves when the variable was fetched
	 */
	getVariable(params) {
		return this._call(() => this._particle.getVariable(Object.assign({
			auth: this._accessToken
		}, params)))
			.then(response => {
				return response.body.result;
			}, (error) => {
				throw error;
			});
	}

	/**
	 * Call a device function
	 * @param  {Object} options Options for this API call
	 * @param  {String} options.deviceId Device ID or Name
	 * @param  {String} options.name     Function name
	 * @param  {String} options.argument Function argument
	 * @param  {String} [options.product] Device in this product ID or slug
	 * @param  {String} options.auth     Access Token
	 * @return {Promise} Resolves when the function was called
	 */
	callFunction(options) {
		const params = Object.assign({}, options);
		params.argument = serializeParticleString(params.argument, 'function argument');

		return this._call(() => this._particle.callFunction(Object.assign({
			auth: this._accessToken
		}, params)))
			.then(response => {
				return response.body.return_value;
			}, (error) => {
				throw error;
			});
	}

	request(params) {
		return this._call(async () => {
			const url = new URL(params.uri);
			if (url.origin !== PARTICLE_API_ORIGIN || url.username || url.password || url.hash) {
				throw new Error('Particle API requests must remain beneath https://api.particle.io/');
			}

			Object.entries(params.query || {}).forEach(([name, value]) => {
				const values = Array.isArray(value) ? value : [value];
				values.forEach((entry) => url.searchParams.append(name, String(entry)));
			});

			const headers = new globalThis.Headers(params.headers || {});
			headers.set('Authorization', `Bearer ${this._accessToken}`);
			const { body, contentType } = serializeRequestBody(params.data);
			if (contentType && !headers.has('Content-Type')) {
				headers.set('Content-Type', contentType);
			}

			const response = await this._fetch(url, {
				method: String(params.method).toUpperCase(),
				headers,
				body,
				redirect: 'error'
			});
			const mediaType = responseMediaType(response);
			if (!isJsonMediaType(mediaType) && !isTextMediaType(mediaType)) {
				const error = new Error(`Unsupported Particle API response type: ${mediaType}`);
				error.statusCode = response.status;
				throw error;
			}

			const text = await response.text();
			let responseBody = text;
			if (text && isJsonMediaType(mediaType)) {
				try {
					responseBody = JSON.parse(text);
				} catch (error) {
					const invalidJsonError = new Error('Invalid JSON response from Particle Cloud', { cause: error });
					invalidJsonError.statusCode = response.status;
					invalidJsonError.body = text;
					throw invalidJsonError;
				}
			}

			if (!response.ok) {
				const error = new Error(`Particle Cloud request failed with status ${response.status}`);
				error.statusCode = response.status;
				error.body = responseBody;
				throw error;
			}

			return {
				statusCode: response.status,
				body: responseBody
			};
		});
	}

	/**
	 * Close the stream, remove all timers, listeners etc.
	 */
	async cleanup() {
		this._closed = true;
		clearTimeout(this._expirationTimer);

		await Promise.all(Array.from(this._subscriptions, (subscription) => {
			return this._stopSubscription(subscription);
		}));

		if (this._ownsAccessToken && this._accessToken) {
			await this._particle.deleteCurrentAccessToken({
				auth: this._accessToken
			});
		}

		this._accessToken = this._authType === 'accessToken' ? this._auth.accessToken : null;
		this._ownsAccessToken = false;
		this._loginPromise = null;
	}

	async _connectSubscription(subscription) {
		if (subscription.stopped || this._closed) {
			return;
		}

		const stream = await this._call(() => this._particle.getEventStream(Object.assign({
			auth: this._accessToken
		}, subscription.options)));

		if (subscription.stopped || this._closed) {
			stream.abort();
			return;
		}

		subscription.stream = stream;
		subscription.onTerminal = () => this._scheduleSubscriptionReconnect(subscription);
		stream.on('event', subscription.onEvent);
		stream.on('error', subscription.onTerminal);
		stream.on('end', subscription.onTerminal);
	}

	_detachSubscriptionStream(subscription) {
		if (!subscription.stream) {
			return;
		}

		subscription.stream.removeListener('event', subscription.onEvent);
		subscription.stream.removeListener('error', subscription.onTerminal);
		subscription.stream.removeListener('end', subscription.onTerminal);
	}

	_scheduleSubscriptionReconnect(subscription) {
		if (subscription.stopped || this._closed || subscription.reconnectTimer) {
			return;
		}

		this._detachSubscriptionStream(subscription);
		if (subscription.stream) {
			subscription.stream.abort();
		}
		subscription.stream = null;
		const baseDelay = Math.min(30000, 1000 * (2 ** subscription.reconnectAttempts));
		const delay = baseDelay + Math.floor(baseDelay * 0.25 * this._random());
		subscription.reconnectAttempts += 1;
		subscription.reconnectTimer = setTimeout(async () => {
			subscription.reconnectTimer = null;

			try {
				await this._connectSubscription(subscription);
				subscription.reconnectAttempts = 0;
			} catch (error) {
				this._logger.error(`Failed to reconnect Particle event stream: ${error.message || error}`);
				this._scheduleSubscriptionReconnect(subscription);
			}
		}, delay);
	}

	async _stopSubscription(subscription) {
		if (subscription.stopped) {
			return;
		}

		subscription.stopped = true;
		clearTimeout(subscription.reconnectTimer);
		this._detachSubscriptionStream(subscription);

		if (subscription.stream) {
			subscription.stream.abort();
		}

		subscription.stream = null;
		this._subscriptions.delete(subscription);
	}

	_call(operation) {
		return Promise.resolve().then(operation).catch((error) => {
			throw this._normalizeError(error);
		});
	}

	_normalizeError(error) {
		if (error && error.originalError) {
			return error;
		}

		const response = error && error.response;
		const body = error && error.body !== undefined ? error.body : response && response.body;
		const statusCode = error && (error.statusCode || error.status) || response && response.statusCode;
		const particleMessage = body && typeof body === 'object'
			? body.error_description || body.error || body.message
			: null;
		const normalized = new Error(particleMessage || error && error.message || 'Particle Cloud request failed', {
			cause: error
		});

		normalized.statusCode = statusCode;
		normalized.body = body;
		normalized.originalError = error;
		return normalized;
	}

	/**
	 * Instantiate Particle and set the config
	 *
	 * @private
	 */
	_init() {
		this._particle = new Particle({
			clientId: this._auth.clientId,
			clientSecret: this._auth.clientSecret
		});
		this._particle.setContext('tool', {
			name: 'node-red-contrib-particle-cloud'
		});
	}

	/**
	 * Callback that fetches a new token and recreates all
	 * event callbacks to prevent data loss.
	 *
	 * @private
	 */
	async _reauthenticate() {
		if (this._authType === 'accessToken' || this._closed) {
			return;
		}

		if (this._refreshPromise) {
			return this._refreshPromise;
		}

		this._logger.log('Reauthenticating...');
		const previousToken = this._accessToken;
		this._loginPromise = null;

		this._refreshPromise = this.login().then(async (token) => {
			if (previousToken && previousToken !== token) {
				try {
					await this._particle.deleteCurrentAccessToken({ auth: previousToken });
				} catch (error) {
					this._logger.error(`Failed to revoke replaced Particle access token: ${error.message || error}`);
				}
			}

			return token;
		}).catch((error) => {
			const retryIn = 5;
			this._logger.error(`Failed to reauthenticate. Trying again in ${retryIn} seconds`);
			this._expirationTimer = setTimeout(this._reauthenticate.bind(this), retryIn * 1000);
		}).finally(() => {
			this._refreshPromise = null;
		});

		return this._refreshPromise;
	}
};
