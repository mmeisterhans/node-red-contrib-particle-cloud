'use strict';

const ParticleBaseNode = require('../../src/particle-base-node');

module.exports = (RED) => {
	function ParticleVariableNode(node) {
		RED.nodes.createNode(this, node);

		new ParticleBaseNode({
			self: this,
			node: node,
			RED: RED,
			properties: ['name', 'endpoint', 'device', 'productIdOrSlug', 'variable'],
			inputProperties: ['device', 'variable'],
			functionName: 'getVariable',
			functionArguments: [
				{ key: 'deviceId', value: 'device' },
				{ key: 'name', value: 'variable' },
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
					{ key: 'variable', value: 'variable' },
					{ key: 'device', value: 'device' }
				],
				status: 'fetched'
			},
			info: {
				status: 'fetching'
			},
			error: {
				status: 'failed',
				onRuntime: 'Failed to fetch variable'
			}
		});
	}

	RED.nodes.registerType('particle-cloud-variable', ParticleVariableNode);


};
