'use strict';

const assert = require('node:assert/strict');
const helper = require('node-red-node-test-helper');

const configNode = require('../nodes/config/config');

helper.init(require.resolve('node-red'));

describe('particle-cloud-config', () => {
	beforeEach((done) => {
		helper.startServer(done);
	});

	afterEach((done) => {
		helper.unload();
		helper.stopServer(done);
	});

	it('owns one API service and loads the access token from credentials', (done) => {
		const flow = [{
			id: 'config-1',
			type: 'particle-cloud-config',
			authType: 'accessToken'
		}];

		helper.load(configNode, flow, {
			'config-1': { accessToken: 'configured-token' }
		}, async () => {
			try {
				const node = helper.getNode('config-1');
				const firstApi = node.getApi();
				const secondApi = node.getApi();

				assert.equal(firstApi, secondApi);
				assert.equal(await firstApi.login(), 'configured-token');
				done();
			} catch (error) {
				done(error);
			}
		});
	});

	it('loads OAuth client credentials from the credential store', (done) => {
		const flow = [{
			id: 'config-1',
			type: 'particle-cloud-config',
			authType: 'oauthClient',
			clientId: 'client-id'
		}];

		helper.load(configNode, flow, {
			'config-1': { clientSecret: 'client-secret' }
		}, () => {
			try {
				const node = helper.getNode('config-1');

				assert.equal(node.authType, 'oauthClient');
				assert.equal(node.clientId, 'client-id');
				assert.equal(node.clientSecret, 'client-secret');
				done();
			} catch (error) {
				done(error);
			}
		});
	});
});