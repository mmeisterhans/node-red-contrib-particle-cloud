'use strict';

const ParticleBaseNode = require('../../src/particle-base-node');

module.exports = (RED) => {
	function ParticleFunctionNode(node) {
		RED.nodes.createNode(this, node);

		new ParticleBaseNode({
			self: this,
			node: node,
			RED: RED,
			properties: ['name', 'endpoint', 'device', 'productIdOrSlug', 'function', 'argument', 'payload'],
			inputProperties: ['device', 'function', 'argument', 'payload'],
			functionName: 'callFunction',
			functionArguments: [
				{ key: 'deviceId', value: 'device' },
				{ key: 'name', value: 'function' },
				{ key: 'argument', customValue: ({ argument, payload }) => argument !== undefined && argument !== null && argument !== '' ? argument : payload },
				{ key: 'product', customValue: ({ endpoint, productIdOrSlug }) => endpoint === 'product' ? productIdOrSlug : undefined }
			],
			mandatoryArguments: [
				'deviceId',
				'name',
				{ key: 'product', label: 'productIdOrSlug', when: ({ endpoint }) => endpoint === 'product' }
			],
			validValues: { endpoint: ['user', 'product'] },
			success: {
				fields: [
					{ key: 'payload' },
					{ key: 'function', value: 'function' },
					{ key: 'device', value: 'device' }
				],
				status: 'called'
			},
			info: {
				status: 'calling'
			},
			error: {
				status: 'failed',
				onRuntime: 'Failed to call function'
			}
		});
	}

	RED.nodes.registerType('particle-cloud-function', ParticleFunctionNode);

};
