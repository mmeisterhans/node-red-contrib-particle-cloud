'use strict';

const Api = require('../../src/api');

module.exports = (RED) => {
	function ParticleConfigNode(n) {
		RED.nodes.createNode(this, n);
		const credentials = this.credentials || {};

		this.authType = n.authType || (credentials.accessToken ? 'accessToken' : 'oauthClient');
		this.clientId = n.clientId;
		this.accessToken = credentials.accessToken;
		this.clientSecret = credentials.clientSecret;
		this._api = null;

		this.getApi = () => {
			if (!this._api) {
				this._api = new Api(this, this);
			}

			return this._api;
		};

		this.on('close', (removed, done) => {
			if (!this._api) {
				done();
				return;
			}

			this._api.cleanup().then(() => done(), done);
		});
	}

	RED.nodes.registerType('particle-cloud-config', ParticleConfigNode, {
		credentials: {
			accessToken: { type: 'password' },
			clientSecret: { type: 'password' }
		}
	});

};
