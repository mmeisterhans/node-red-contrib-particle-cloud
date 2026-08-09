'use strict';

const ParticleBaseNode = require('../../src/particle-base-node');
const {
	normalizeParticleApiHeaders,
	normalizeParticleApiMethod,
	normalizeParticleApiQuery,
	normalizeParticleApiUrl
} = require('../../src/particle-request');

module.exports = (RED) => {
	function ParticleAPINode(node) {
		RED.nodes.createNode(this, node);

		new ParticleBaseNode({
			self: this,
			node: node,
			RED: RED,
			properties: ['name', 'method', 'url'],
			inputProperties: ['method', 'url', 'query', 'headers', 'payload'],
			functionName: 'request',
			functionArguments: [
				{ key: 'uri', customValue: ({ url }) => normalizeParticleApiUrl(url) },
				{ key: 'method', customValue: ({ method }) => normalizeParticleApiMethod(method) },
				{ key: 'query', customValue: ({ query }) => normalizeParticleApiQuery(query) },
				{ key: 'headers', customValue: ({ headers }) => normalizeParticleApiHeaders(headers) },
				{
					key: 'data',
					customValue: ({ method, payload }) => String(method).toLowerCase() === 'get' ? undefined : payload
				}
			],
			mandatoryArguments: ['uri', 'method'],
			success: {
				fields: [
					{ key: 'payload', path: 'body' },
					{ key: 'statusCode', path: 'statusCode' }
				],
				status: 'got response'
			},
			info: {
				status: 'requesting'
			},
			error: {
				status: 'failed',
				onRuntime: 'Failed to call endpoint',
				onConfig: 'Configuration error'
			}
		});
	}

	RED.nodes.registerType('particle-cloud-api', ParticleAPINode);

};
