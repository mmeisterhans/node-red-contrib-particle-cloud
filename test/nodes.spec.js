'use strict';

const assert = require('node:assert/strict');
const helper = require('node-red-node-test-helper');
const sinon = require('sinon');

const apiNode = require('../nodes/api/api');
const functionNode = require('../nodes/function/function');
const publishNode = require('../nodes/publish/publish');
const subscribeNode = require('../nodes/subscribe/subscribe');
const variableNode = require('../nodes/variable/variable');

helper.init(require.resolve('node-red'));

describe('Particle operation nodes', () => {
	let api;

	function testNodes(RED) {
		function TestConfigNode(config) {
			RED.nodes.createNode(this, config);
			this.getApi = () => api;
		}

		RED.nodes.registerType('test-particle-cloud-config', TestConfigNode);
	}

	beforeEach((done) => {
		api = {
			login: sinon.stub().resolves('token'),
			publishEvent: sinon.stub().resolves({ body: { ok: true } }),
			listenToEventStream: sinon.stub().resolves({ stop: sinon.stub().resolves() }),
			callFunction: sinon.stub().resolves(0),
			getVariable: sinon.stub().resolves(false),
			request: sinon.stub().resolves({ statusCode: 200, body: { ok: true } })
		};
		helper.startServer(done);
	});

	afterEach((done) => {
		helper.unload();
		helper.stopServer(done);
	});

	it('loads operation types and keeps function and subscribe output shapes', (done) => {
		const flow = [
			{ id: 'config-1', type: 'test-particle-cloud-config' },
			{ id: 'publish-1', type: 'particle-cloud-publish', auth: 'config-1', endpoint: 'user', event: 'test' },
			{ id: 'subscribe-1', type: 'particle-cloud-subscribe', auth: 'config-1', endpoint: 'user', event: 'test' },
			{ id: 'function-1', type: 'particle-cloud-function', auth: 'config-1', endpoint: 'user', device: '', function: '' },
			{ id: 'variable-1', type: 'particle-cloud-variable', auth: 'config-1', endpoint: 'user', device: '', variable: '' },
			{ id: 'api-1', type: 'particle-cloud-api', auth: 'config-1', method: 'get', url: '' }
		];

		helper.load(
			[testNodes, publishNode, subscribeNode, functionNode, variableNode, apiNode],
			flow,
			async () => {
				try {
					['publish-1', 'subscribe-1', 'function-1', 'variable-1', 'api-1'].forEach((id) => {
						assert.ok(helper.getNode(id));
					});

					await new Promise((resolve) => setImmediate(resolve));
					const subscribe = helper.getNode('subscribe-1');
					subscribe.send = sinon.stub();
					api.listenToEventStream.firstCall.args[0].onEvent({
						name: 'test/status', data: 'online', published_at: 'now', device_id: 'device-id'
					});
					sinon.assert.calledOnceWithExactly(subscribe.send, {
						event: 'test/status', payload: 'online', published_at: 'now', device: 'device-id'
					});

					const functionOperation = helper.getNode('function-1');
					functionOperation.send = sinon.stub();
					functionOperation.receive({ device: 'device-id', function: 'setState', argument: false });
					await new Promise((resolve) => setImmediate(resolve));
					const send = functionOperation.send;
					const result = send.firstCall.args[0];
					assert.equal(result.payload, 0);
					assert.equal(result.argument, false);
					assert.equal(result.function, 'setState');
					assert.equal(result.device, 'device-id');
					done();
				} catch (error) {
					done(error);
				}
			}
		);
	});

	it('reports invalid credentials without crashing during startup', (done) => {
		const authenticationError = new Error('Invalid Particle credentials');
		api.login.rejects(authenticationError);
		const flow = [
			{ id: 'config-1', type: 'test-particle-cloud-config' },
			{ id: 'publish-1', type: 'particle-cloud-publish', auth: 'config-1', endpoint: 'user', event: 'test' },
			{ id: 'subscribe-1', type: 'particle-cloud-subscribe', auth: 'config-1', endpoint: 'user', event: 'test' },
			{ id: 'function-1', type: 'particle-cloud-function', auth: 'config-1', endpoint: 'user', device: '', function: '' },
			{ id: 'variable-1', type: 'particle-cloud-variable', auth: 'config-1', endpoint: 'user', device: '', variable: '' },
			{ id: 'api-1', type: 'particle-cloud-api', auth: 'config-1', method: 'get', url: '' }
		];

		helper.load(
			[testNodes, publishNode, subscribeNode, functionNode, variableNode, apiNode],
			flow,
			async () => {
				try {
					await new Promise((resolve) => setImmediate(resolve));
					const subscribe = helper.getNode('subscribe-1');

					['publish-1', 'subscribe-1', 'function-1', 'variable-1', 'api-1'].forEach((id) => {
						assert.ok(helper.getNode(id));
					});
					assert.equal(subscribe.error.calledOnce, true);
					assert.equal(subscribe.error.firstCall.args[0], authenticationError);
					done();
				} catch (error) {
					done(error);
				}
			}
		);
	});

	it('ignores Inject payloads for API GET requests', (done) => {
		const flow = [
			{ id: 'config-1', type: 'test-particle-cloud-config' },
			{ id: 'api-1', type: 'particle-cloud-api', auth: 'config-1', method: 'get', url: 'v1/devices' }
		];

		helper.load([testNodes, apiNode], flow, async () => {
			try {
				const operation = helper.getNode('api-1');
				operation.receive({ payload: Date.now() });
				await new Promise((resolve) => setImmediate(resolve));

				sinon.assert.calledOnceWithExactly(api.request, {
					uri: 'https://api.particle.io/v1/devices',
					method: 'get',
					query: undefined,
					headers: undefined,
					data: undefined
				});
				done();
			} catch (error) {
				done(error);
			}
		});
	});

	it('uses message API request primitives when method and URL are not configured', (done) => {
		const flow = [
			{ id: 'config-1', type: 'test-particle-cloud-config' },
			{ id: 'api-1', type: 'particle-cloud-api', auth: 'config-1', method: '', url: '' }
		];

		helper.load([testNodes, apiNode], flow, async () => {
			try {
				const operation = helper.getNode('api-1');
				operation.receive({
					method: 'PATCH',
					url: 'v1/devices/device-id',
					query: { format: 'full', include: ['variables', 'functions'] },
					headers: { Accept: 'application/json' },
					payload: { name: 'device-name' }
				});
				await new Promise((resolve) => setImmediate(resolve));

				sinon.assert.calledOnceWithExactly(api.request, {
					uri: 'https://api.particle.io/v1/devices/device-id',
					method: 'patch',
					query: { format: 'full', include: ['variables', 'functions'] },
					headers: { Accept: 'application/json' },
					data: { name: 'device-name' }
				});
				done();
			} catch (error) {
				done(error);
			}
		});
	});

	it('routes function calls through the selected Product endpoint', (done) => {
		const flow = [
			{ id: 'config-1', type: 'test-particle-cloud-config' },
			{
				id: 'function-1',
				type: 'particle-cloud-function',
				auth: 'config-1',
				endpoint: 'product',
				productIdOrSlug: 'weather-stations',
				device: 'device-id',
				function: 'setState'
			}
		];

		helper.load([testNodes, functionNode], flow, async () => {
			try {
				const functionOperation = helper.getNode('function-1');
				functionOperation.receive({ argument: 'on', payload: 'ignored' });
				await new Promise((resolve) => setImmediate(resolve));

				sinon.assert.calledOnceWithExactly(api.callFunction, {
					deviceId: 'device-id',
					name: 'setState',
					argument: 'on',
					product: 'weather-stations'
				});
				done();
			} catch (error) {
				done(error);
			}
		});
	});

	it('uses msg.payload as a function argument fallback', (done) => {
		const flow = [
			{ id: 'config-1', type: 'test-particle-cloud-config' },
			{
				id: 'function-1',
				type: 'particle-cloud-function',
				auth: 'config-1',
				endpoint: 'user',
				device: 'device-id',
				function: 'setState',
				argument: ''
			}
		];

		helper.load([testNodes, functionNode], flow, async () => {
			try {
				const functionOperation = helper.getNode('function-1');
				functionOperation.receive({ payload: 67 });
				await new Promise((resolve) => setImmediate(resolve));

				sinon.assert.calledOnceWithExactly(api.callFunction, {
					deviceId: 'device-id',
					name: 'setState',
					argument: 67,
					product: undefined
				});
				done();
			} catch (error) {
				done(error);
			}
		});
	});

	it('prefers a configured function argument over message values', (done) => {
		const flow = [
			{ id: 'config-1', type: 'test-particle-cloud-config' },
			{
				id: 'function-1',
				type: 'particle-cloud-function',
				auth: 'config-1',
				endpoint: 'user',
				device: 'device-id',
				function: 'setState',
				argument: 'configured'
			}
		];

		helper.load([testNodes, functionNode], flow, async () => {
			try {
				const functionOperation = helper.getNode('function-1');
				functionOperation.receive({ argument: 'message', payload: 'payload' });
				await new Promise((resolve) => setImmediate(resolve));

				sinon.assert.calledOnceWithExactly(api.callFunction, {
					deviceId: 'device-id',
					name: 'setState',
					argument: 'configured',
					product: undefined
				});
				done();
			} catch (error) {
				done(error);
			}
		});
	});

	it('routes variable, publish, and subscribe operations through the Product endpoint', (done) => {
		const productContext = {
			auth: 'config-1',
			endpoint: 'product',
			productIdOrSlug: 'weather-stations'
		};
		const flow = [
			{ id: 'config-1', type: 'test-particle-cloud-config' },
			Object.assign({ id: 'variable-1', type: 'particle-cloud-variable', device: 'device-id', variable: 'temperature' }, productContext),
			Object.assign({ id: 'publish-1', type: 'particle-cloud-publish', event: 'status' }, productContext),
			Object.assign({ id: 'subscribe-1', type: 'particle-cloud-subscribe', event: 'status', device: '' }, productContext)
		];

		helper.load([testNodes, variableNode, publishNode, subscribeNode], flow, async () => {
			try {
				const variableOperation = helper.getNode('variable-1');
				const publishOperation = helper.getNode('publish-1');

				variableOperation.receive({});
				publishOperation.receive({ payload: 'online' });
				await new Promise((resolve) => setImmediate(resolve));

				sinon.assert.calledOnceWithExactly(api.getVariable, {
					deviceId: 'device-id',
					name: 'temperature',
					product: 'weather-stations'
				});
				sinon.assert.calledOnceWithExactly(api.publishEvent, {
					name: 'status',
					product: 'weather-stations',
					data: 'online',
					isPrivate: true
				});
				sinon.assert.calledOnce(api.listenToEventStream);
				assert.equal(api.listenToEventStream.firstCall.args[0].deviceId, undefined);
				assert.equal(api.listenToEventStream.firstCall.args[0].name, 'status');
				assert.equal(api.listenToEventStream.firstCall.args[0].product, 'weather-stations');
				done();
			} catch (error) {
				done(error);
			}
		});
	});

	it('prefers msg.data over msg.payload when Publish data is not configured', (done) => {
		const flow = [
			{ id: 'config-1', type: 'test-particle-cloud-config' },
			{ id: 'publish-1', type: 'particle-cloud-publish', auth: 'config-1', endpoint: 'user', event: 'status', data: '' }
		];

		helper.load([testNodes, publishNode], flow, async () => {
			try {
				const publishOperation = helper.getNode('publish-1');
				publishOperation.receive({ data: false, payload: 'ignored' });
				await new Promise((resolve) => setImmediate(resolve));

				sinon.assert.calledOnceWithExactly(api.publishEvent, {
					name: 'status',
					product: undefined,
					data: false,
					isPrivate: true
				});
				done();
			} catch (error) {
				done(error);
			}
		});
	});

	it('prefers configured Publish data over message values', (done) => {
		const flow = [
			{ id: 'config-1', type: 'test-particle-cloud-config' },
			{
				id: 'publish-1',
				type: 'particle-cloud-publish',
				auth: 'config-1',
				endpoint: 'user',
				event: 'status',
				data: 'configured'
			}
		];

		helper.load([testNodes, publishNode], flow, async () => {
			try {
				const publishOperation = helper.getNode('publish-1');
				publishOperation.receive({ data: 'message', payload: 'fallback' });
				await new Promise((resolve) => setImmediate(resolve));

				sinon.assert.calledOnceWithExactly(api.publishEvent, {
					name: 'status',
					product: undefined,
					data: 'configured',
					isPrivate: true
				});
				done();
			} catch (error) {
				done(error);
			}
		});
	});

	it('rejects unknown endpoints and Product endpoints without a product identifier', (done) => {
		const flow = [
			{ id: 'config-1', type: 'test-particle-cloud-config' },
			{ id: 'invalid-endpoint', type: 'particle-cloud-publish', auth: 'config-1', endpoint: 'invalid', event: 'test' },
			{ id: 'missing-product', type: 'particle-cloud-variable', auth: 'config-1', endpoint: 'product', device: 'device-id', variable: 'temperature' }
		];

		helper.load([testNodes, publishNode, variableNode], flow, async () => {
			try {
				const invalidEndpoint = helper.getNode('invalid-endpoint');
				const missingProduct = helper.getNode('missing-product');

				invalidEndpoint.receive({ payload: 'data' });
				await new Promise((resolve) => setImmediate(resolve));
				assert.equal(invalidEndpoint.error.firstCall.args[0], 'Invalid endpoint parameter');

				missingProduct.receive({});
				await new Promise((resolve) => setImmediate(resolve));
				assert.equal(invalidEndpoint.error.called, true);
				assert.equal(missingProduct.error.called, true);
				sinon.assert.notCalled(api.publishEvent);
				sinon.assert.notCalled(api.getVariable);
				done();
			} catch (error) {
				done(error);
			}
		});
	});
});