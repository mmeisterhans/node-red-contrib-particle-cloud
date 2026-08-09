'use strict';

const assert = require('node:assert/strict');
const EventEmitter = require('node:events');
const sinon = require('sinon');

const Api = require('../src/api');

function createApi() {
	return new Api(
		{ clientId: 'client', clientSecret: 'secret' },
		{ log: sinon.stub(), error: sinon.stub() }
	);
}

describe('Api', () => {
	let clock;

	afterEach(() => {
		if (clock) {
			clock.restore();
			clock = null;
		}
	});

	it('schedules OAuth renewal before expires_in seconds elapse', async () => {
		clock = sinon.useFakeTimers();
		const api = createApi();
		api._particle.loginAsClientOwner = sinon.stub().resolves({
			body: {
				access_token: 'token',
				expires_in: 3600
			}
		});
		api._reauthenticate = sinon.stub();

		await api.login();
		await clock.tickAsync(3539999);
		assert.equal(api._reauthenticate.callCount, 0);

		await clock.tickAsync(1);
		assert.equal(api._reauthenticate.callCount, 1);
	});

	it('uses configured access tokens without OAuth login or revocation', async () => {
		const api = new Api(
			{ authType: 'accessToken', accessToken: 'configured-token' },
			{ log: sinon.stub(), error: sinon.stub() }
		);
		api._particle.loginAsClientOwner = sinon.stub();
		api._particle.deleteCurrentAccessToken = sinon.stub().resolves();

		assert.equal(await api.login(), 'configured-token');
		await api.cleanup();

		sinon.assert.notCalled(api._particle.loginAsClientOwner);
		sinon.assert.notCalled(api._particle.deleteCurrentAccessToken);
	});

	it('validates authentication configuration before contacting Particle', async () => {
		const logger = { log: sinon.stub(), error: sinon.stub() };
		const missingClientId = new Api({ authType: 'oauthClient', clientId: ' ', clientSecret: 'secret' }, logger);
		const missingClientSecret = new Api({ authType: 'oauthClient', clientId: 'client', clientSecret: ' ' }, logger);
		const unsupported = new Api({ authType: 'password' }, logger);

		await assert.rejects(missingClientId.login(), /OAuth client ID is required/);
		await assert.rejects(missingClientSecret.login(), /OAuth client secret is required/);
		await assert.rejects(unsupported.login(), /Unsupported Particle authentication type/);
	});

	it('serializes concurrent OAuth client logins', async () => {
		clock = sinon.useFakeTimers();
		const api = createApi();
		api._particle.loginAsClientOwner = sinon.stub().resolves({
			body: { access_token: 'owned-token', expires_in: 3600 }
		});

		const tokens = await Promise.all([api.login(), api.login()]);

		assert.deepEqual(tokens, ['owned-token', 'owned-token']);
		sinon.assert.calledOnce(api._particle.loginAsClientOwner);
	});

	it('passes the access token to publishEvent', async () => {
		const api = createApi();
		api._accessToken = 'token';
		api._particle.publishEvent = sinon.stub().resolves({ body: { ok: true } });

		await api.publishEvent({ name: 'event', data: 'value', isPrivate: true });

		sinon.assert.calledOnceWithExactly(api._particle.publishEvent, {
			auth: 'token',
			name: 'event',
			data: 'value',
			isPrivate: true
		});
	});

	it('converts numeric event data to a string without mutating the caller options', async () => {
		const api = createApi();
		api._accessToken = 'token';
		api._particle.publishEvent = sinon.stub().resolves({ body: { ok: true } });
		const options = {
			name: 'event',
			data: 1720000000000,
			product: 'product-id',
			isPrivate: true
		};

		await api.publishEvent(options);

		sinon.assert.calledOnceWithExactly(api._particle.publishEvent, {
			auth: 'token',
			name: 'event',
			data: '1720000000000',
			product: 'product-id',
			isPrivate: true
		});
		assert.equal(options.data, 1720000000000);
	});

	it('serializes structured event data as JSON without mutating the caller options', async () => {
		const api = createApi();
		api._accessToken = 'token';
		api._particle.publishEvent = sinon.stub().resolves({ body: { ok: true } });
		const data = { state: 1, flags: [true, false] };
		const options = { name: 'event', data, isPrivate: true };

		await api.publishEvent(options);

		sinon.assert.calledOnceWithExactly(api._particle.publishEvent, {
			auth: 'token',
			name: 'event',
			data: '{"state":1,"flags":[true,false]}',
			isPrivate: true
		});
		assert.equal(options.data, data);
	});

	it('normalizes variable and function responses', async () => {
		const api = createApi();
		api._accessToken = 'token';
		api._particle.getVariable = sinon.stub().resolves({ body: { result: false } });
		api._particle.callFunction = sinon.stub().resolves({ body: { return_value: 0 } });

		assert.equal(await api.getVariable({ deviceId: 'device', name: 'ready' }), false);
		assert.equal(await api.callFunction({ deviceId: 'device', name: 'setState', argument: '0' }), 0);
		sinon.assert.calledWithExactly(api._particle.getVariable, {
			auth: 'token', deviceId: 'device', name: 'ready'
		});
		sinon.assert.calledWithExactly(api._particle.callFunction, {
			auth: 'token', deviceId: 'device', name: 'setState', argument: '0'
		});
	});

	it('converts numeric function arguments to strings without mutating the caller options', async () => {
		const api = createApi();
		api._accessToken = 'token';
		api._particle.callFunction = sinon.stub().resolves({ body: { return_value: 0 } });
		const options = {
			deviceId: 'device',
			name: 'setState',
			argument: 1720000000000,
			product: 'product-id'
		};

		await api.callFunction(options);

		sinon.assert.calledOnceWithExactly(api._particle.callFunction, {
			auth: 'token',
			deviceId: 'device',
			name: 'setState',
			argument: '1720000000000',
			product: 'product-id'
		});
		assert.equal(options.argument, 1720000000000);
	});

	it('serializes structured function arguments and rejects circular values', async () => {
		const api = createApi();
		api._accessToken = 'token';
		api._particle.callFunction = sinon.stub().resolves({ body: { return_value: 0 } });
		const argument = ['on', { level: 2 }];

		await api.callFunction({ deviceId: 'device', name: 'setState', argument });

		sinon.assert.calledOnceWithExactly(api._particle.callFunction, {
			auth: 'token',
			deviceId: 'device',
			name: 'setState',
			argument: '["on",{"level":2}]'
		});

		const circular = {};
		circular.self = circular;
		assert.throws(
			() => api.callFunction({ deviceId: 'device', name: 'setState', argument: circular }),
			/Unable to serialize function argument as JSON/
		);
		assert.throws(
			() => api.callFunction({
				deviceId: 'device',
				name: 'setState',
				argument: { toJSON: () => undefined }
			}),
			/Unable to serialize function argument as JSON/
		);
		sinon.assert.calledOnce(api._particle.callFunction);
	});

	it('preserves Particle error status and body when normalizing failures', async () => {
		const api = createApi();
		api._accessToken = 'token';
		const originalError = {
			statusCode: 401,
			body: { error: 'invalid_token' }
		};
		api._particle.getVariable = sinon.stub().rejects(originalError);

		await assert.rejects(
			api.getVariable({ deviceId: 'device', name: 'ready' }),
			(error) => {
				assert.equal(error.message, 'invalid_token');
				assert.equal(error.statusCode, 401);
				assert.equal(error.body, originalError.body);
				assert.equal(error.originalError, originalError);
				return true;
			}
		);
	});

	it('sends authenticated generic requests with query parameters and JSON data', async () => {
		const api = createApi();
		api._accessToken = 'token';
		api._fetch = sinon.stub().resolves(new globalThis.Response('{"id":"device"}', {
			status: 200,
			headers: { 'Content-Type': 'application/json' }
		}));

		assert.deepEqual(await api.request({
			method: 'patch',
			uri: 'https://api.particle.io/v1/devices/device-id?existing=true',
			query: { include: ['variables', 'functions'], page: 2 },
			headers: { Accept: 'application/json' },
			data: { name: 'device-name' }
		}), { statusCode: 200, body: { id: 'device' } });

		sinon.assert.calledOnce(api._fetch);
		const [url, options] = api._fetch.firstCall.args;
		assert.equal(url.toString(), 'https://api.particle.io/v1/devices/device-id?existing=true&include=variables&include=functions&page=2');
		assert.equal(options.method, 'PATCH');
		assert.equal(options.redirect, 'error');
		assert.equal(options.headers.get('authorization'), 'Bearer token');
		assert.equal(options.headers.get('accept'), 'application/json');
		assert.equal(options.headers.get('content-type'), 'application/json');
		assert.equal(options.body, '{"name":"device-name"}');
	});

	it('decodes text, CSV, and empty generic API responses', async () => {
		const api = createApi();
		api._accessToken = 'token';
		api._fetch = sinon.stub();
		api._fetch.onFirstCall().resolves(new globalThis.Response('plain response', {
			status: 200,
			headers: { 'Content-Type': 'text/plain' }
		}));
		api._fetch.onSecondCall().resolves(new globalThis.Response('id,name\n1,device', {
			status: 200,
			headers: { 'Content-Type': 'text/csv' }
		}));
		api._fetch.onThirdCall().resolves(new globalThis.Response(null, { status: 204 }));

		assert.deepEqual(await api.request({ method: 'get', uri: 'https://api.particle.io/v1/text' }), {
			statusCode: 200, body: 'plain response'
		});
		assert.deepEqual(await api.request({ method: 'get', uri: 'https://api.particle.io/v1/csv' }), {
			statusCode: 200, body: 'id,name\n1,device'
		});
		assert.deepEqual(await api.request({ method: 'delete', uri: 'https://api.particle.io/v1/device' }), {
			statusCode: 204, body: ''
		});
	});

	it('rejects external URLs, binary responses, and unsupported request bodies', async () => {
		const api = createApi();
		api._accessToken = 'token';
		api._fetch = sinon.stub().resolves(new globalThis.Response(new Uint8Array([1, 2, 3]), {
			status: 200,
			headers: { 'Content-Type': 'application/octet-stream' }
		}));

		await assert.rejects(
			api.request({ method: 'get', uri: 'https://example.com/v1/devices' }),
			/requests must remain beneath/
		);
		await assert.rejects(
			api.request({ method: 'get', uri: 'https://api.particle.io/v1/binary' }),
			(error) => error.statusCode === 200 && /Unsupported Particle API response type/.test(error.message)
		);
		await assert.rejects(
			api.request({ method: 'post', uri: 'https://api.particle.io/v1/devices', data: Buffer.from('data') }),
			/request body must be a string, object, or array/
		);
	});

	it('preserves generic API error response status and body', async () => {
		const api = createApi();
		api._accessToken = 'token';
		api._fetch = sinon.stub().resolves(new globalThis.Response('{"error":"not_found"}', {
			status: 404,
			headers: { 'Content-Type': 'application/json' }
		}));

		await assert.rejects(
			api.request({ method: 'get', uri: 'https://api.particle.io/v1/missing' }),
			(error) => {
				assert.equal(error.message, 'not_found');
				assert.equal(error.statusCode, 404);
				assert.deepEqual(error.body, { error: 'not_found' });
				return true;
			}
		);
	});

	it('does not let generic request headers override authentication', async () => {
		const api = createApi();
		api._accessToken = 'current-token';
		api._fetch = sinon.stub().resolves(new globalThis.Response('{}', {
			status: 200,
			headers: { 'Content-Type': 'application/json' }
		}));

		await api.request({
			method: 'get',
			uri: 'https://api.particle.io/v1/devices',
			headers: { Authorization: 'Bearer attacker-controlled' }
		});

		assert.equal(api._fetch.firstCall.args[1].headers.get('authorization'), 'Bearer current-token');
	});

	it('attaches the event callback to the SDK event stream', async () => {
		const api = createApi();
		api._accessToken = 'token';
		const stream = new EventEmitter();
		stream.abort = sinon.stub();
		api._particle.getEventStream = sinon.stub().resolves(stream);
		const onEvent = sinon.stub();

		await api.listenToEventStream({ onEvent, deviceId: 'mine', name: 'status', product: 'product' });
		stream.emit('event', { data: 'online' });

		sinon.assert.calledOnceWithExactly(api._particle.getEventStream, {
			auth: 'token', deviceId: 'mine', name: 'status', product: 'product'
		});
		sinon.assert.calledOnceWithExactly(onEvent, { data: 'online' });
	});

	it('stops subscriptions independently', async () => {
		const api = createApi();
		api._accessToken = 'token';
		const firstStream = new EventEmitter();
		firstStream.abort = sinon.stub();
		const secondStream = new EventEmitter();
		secondStream.abort = sinon.stub();
		api._particle.getEventStream = sinon.stub();
		api._particle.getEventStream.onFirstCall().resolves(firstStream);
		api._particle.getEventStream.onSecondCall().resolves(secondStream);

		const first = await api.listenToEventStream({ onEvent: sinon.stub(), name: 'first' });
		const second = await api.listenToEventStream({ onEvent: sinon.stub(), name: 'second' });
		await first.stop();

		sinon.assert.calledOnce(firstStream.abort);
		sinon.assert.notCalled(secondStream.abort);
		await second.stop();
	});

	it('reconnects a terminated stream with the current token', async () => {
		clock = sinon.useFakeTimers();
		const api = createApi();
		api._accessToken = 'token';
		api._random = () => 0;
		const firstStream = new EventEmitter();
		firstStream.abort = sinon.stub();
		const replacementStream = new EventEmitter();
		replacementStream.abort = sinon.stub();
		api._particle.getEventStream = sinon.stub();
		api._particle.getEventStream.onFirstCall().resolves(firstStream);
		api._particle.getEventStream.onSecondCall().resolves(replacementStream);
		api._particle.loginAsClientOwner = sinon.stub();
		api._particle.deleteCurrentAccessToken = sinon.stub();

		const subscription = await api.listenToEventStream({ onEvent: sinon.stub(), name: 'status' });
		firstStream.emit('end');
		await clock.tickAsync(999);
		assert.equal(api._particle.getEventStream.callCount, 1);

		await clock.tickAsync(1);
		assert.equal(api._particle.getEventStream.callCount, 2);
		sinon.assert.notCalled(api._particle.loginAsClientOwner);
		sinon.assert.notCalled(api._particle.deleteCurrentAccessToken);
		await subscription.stop();
	});
});