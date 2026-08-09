'use strict';

const assert = require('node:assert/strict');
const EventEmitter = require('node:events');
const sinon = require('sinon');

const ParticleBaseNode = require('../src/particle-base-node');

function createBase({ node = {}, api, functionArguments = [] } = {}) {
	const self = new EventEmitter();
	self.error = sinon.stub();
	self.send = sinon.stub();
	self.status = sinon.stub();
	const auth = { getApi: sinon.stub().returns(api) };
	const RED = { nodes: { getNode: sinon.stub().returns(auth) } };
	const base = new ParticleBaseNode({
		self,
		node: Object.assign({ auth: 'config-1' }, node),
		RED,
		properties: ['device', 'argument'],
		inputProperties: ['device', 'argument'],
		functionName: 'callFunction',
		functionArguments,
		mandatoryArguments: ['deviceId'],
		success: {
			fields: [{ key: 'payload' }, { key: 'argument', value: 'argument' }]
		},
		error: { onRuntime: 'Request failed' },
		info: {}
	});

	return { base, self, auth };
}

describe('ParticleBaseNode', () => {
	it('preserves configured and message values using presence rather than truthiness', () => {
		const api = { login: sinon.stub().resolves() };
		const { base } = createBase({ api, node: { device: 0 } });

		assert.deepEqual(
			base.mergePropertiesFromMsg({ device: 0, argument: undefined }, ['device', 'argument'], {
				device: 42,
				argument: false
			}),
			{ device: 0, argument: false }
		);
		assert.equal(base.hasMandatoryArguments(['deviceId'], { deviceId: 0 }), true);
		assert.equal(base.hasMandatoryArguments(['deviceId'], { deviceId: false }), true);
		assert.equal(base.hasMandatoryArguments(['deviceId'], { deviceId: '' }), false);
		assert.equal(base.hasMandatoryArguments(['deviceId'], { deviceId: '   ' }), false);
	});

	it('reports invalid enum values and conditionally required parameters', () => {
		const api = { login: sinon.stub().resolves() };
		const { base, self } = createBase({ api });
		base.validValues = { endpoint: ['user', 'product'] };

		assert.equal(base.hasValidValues({ endpoint: 'invalid' }), false);
		sinon.assert.calledWithExactly(self.error, 'Invalid endpoint parameter');

		self.error.resetHistory();
		const productRequirement = {
			key: 'product',
			label: 'productIdOrSlug',
			when: ({ endpoint }) => endpoint === 'product'
		};

		assert.equal(base.hasMandatoryArguments([productRequirement], {}, { endpoint: 'user' }), true);
		assert.equal(base.hasMandatoryArguments([productRequirement], {}, { endpoint: 'product' }), false);
		sinon.assert.calledWithExactly(self.error, 'Missing the productIdOrSlug parameter');
	});

	it('registers input immediately and reports asynchronous completion through done', async () => {
		let resolveLogin;
		const loginPromise = new Promise((resolve) => {
			resolveLogin = resolve;
		});
		const api = {
			login: sinon.stub().returns(loginPromise),
			callFunction: sinon.stub().resolves(0),
			cleanup: sinon.stub().resolves()
		};
		const { self, auth } = createBase({
			api,
			functionArguments: [
				{ key: 'deviceId', value: 'device' },
				{ key: 'argument', value: 'argument' }
			]
		});

		assert.equal(self.listenerCount('input'), 1);
		assert.equal(auth.getApi.callCount, 1);

		resolveLogin('token');
		const send = sinon.stub();
		const done = sinon.stub();
		await self.listeners('input')[0]({ device: 'device', argument: false }, send, done);

		sinon.assert.calledOnceWithExactly(api.callFunction, { deviceId: 'device', argument: false });
		sinon.assert.calledOnceWithExactly(send, { device: 'device', argument: false, payload: 0 });
		sinon.assert.calledOnceWithExactly(done);
		sinon.assert.notCalled(api.cleanup);
	});

	it('reports invalid JSON object inputs through done without calling the API', async () => {
		const api = {
			login: sinon.stub().resolves('token'),
			callFunction: sinon.stub().resolves(0)
		};
		const { base, self } = createBase({
			api,
			functionArguments: [
				{ key: 'deviceId', value: 'device' },
				{ key: 'data', value: 'argument', format: 'object' }
			]
		});
		const send = sinon.stub();
		const done = sinon.stub();

		await base.onInput({ device: 'device', argument: 'not-json' }, send, done);

		sinon.assert.notCalled(api.callFunction);
		sinon.assert.notCalled(send);
		sinon.assert.calledOnce(done);
		assert.match(done.firstCall.args[0].message, /Request failed \(Invalid argument: expected a JSON object\)/);
		sinon.assert.notCalled(self.error);
	});

	it('preserves API status and body on errors reported through done', async () => {
		const responseBody = { error: 'not_found' };
		const apiError = Object.assign(new Error('not_found'), {
			statusCode: 404,
			body: responseBody
		});
		const api = {
			login: sinon.stub().resolves('token'),
			callFunction: sinon.stub().rejects(apiError)
		};
		const { base } = createBase({
			api,
			functionArguments: [{ key: 'deviceId', value: 'device' }]
		});
		const done = sinon.stub();

		await base.onInput({ device: 'missing-device' }, sinon.stub(), done);

		sinon.assert.calledOnce(done);
		const nodeError = done.firstCall.args[0];
		assert.equal(nodeError.message, 'Request failed (not_found)');
		assert.equal(nodeError.statusCode, 404);
		assert.equal(nodeError.body, responseBody);
		assert.equal(nodeError.cause, apiError);
	});

	it('stops only its node-owned subscription on close', async () => {
		const handle = { stop: sinon.stub().resolves() };
		const api = {
			login: sinon.stub().resolves('token'),
			listenToEventStream: sinon.stub().resolves(handle),
			cleanup: sinon.stub().resolves()
		};
		const { base } = createBase({ api });
		base.functionName = 'listenToEventStream';
		base.functionArguments = [];
		base.mandatoryArguments = [];

		await base.ready;
		await base.makeAPIRequest({});
		const done = sinon.stub();
		await base.onClose(false, done);

		sinon.assert.calledOnce(handle.stop);
		sinon.assert.notCalled(api.cleanup);
		sinon.assert.calledOnceWithExactly(done);
	});
});