'use strict';

const ParticleBaseNode = require('../../src/particle-base-node');

module.exports = (RED) => {
	function ParticlePublishNode(node) {
		RED.nodes.createNode(this, node);

		new ParticleBaseNode({
			self: this,
			node: node,
			RED: RED,
			properties: ['name', 'endpoint', 'productIdOrSlug', 'event', 'data', 'payload'],
			inputProperties: ['event', 'data', 'payload'],
			functionName: 'publishEvent',
			functionArguments: [
				{ key: 'name', value: 'event' },
				{ key: 'product', customValue: ({ endpoint, productIdOrSlug }) => endpoint === 'product' ? productIdOrSlug : undefined },
				{ key: 'data', customValue: ({ data, payload }) => data !== undefined && data !== null && data !== '' ? data : payload },
				{ key: 'isPrivate', defaultValue: true }
			],
			mandatoryArguments: [
				'name',
				{ key: 'product', label: 'productIdOrSlug', when: ({ endpoint }) => endpoint === 'product' }
			],
			validValues: { endpoint: ['user', 'product'] },
			success: {
				status: 'published'
			},
			info: {
				status: 'publishing'
			},
			error: {
				status: 'failed',
				onRuntime: 'Failed to publish event'
			}
		});
	}

	RED.nodes.registerType('particle-cloud-publish', ParticlePublishNode);

};
