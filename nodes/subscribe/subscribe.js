'use strict';

const helpers = require('../../src/helpers');
const ParticleBaseNode = require('../../src/particle-base-node');

module.exports = (RED) => {
	function ParticleSubscribeNode(node) {
		RED.nodes.createNode(this, node);

		new ParticleBaseNode({
			self: this,
			node: node,
			RED: RED,
			properties: ['name', 'endpoint', 'device', 'productIdOrSlug', 'event'],
			functionName: 'listenToEventStream',
			functionArguments: [
				{ key: 'deviceId', customValue: ({ device, endpoint }) => {
					if (endpoint === 'product') {
						return device === '' ? undefined : device;
					} else {
						return device === '' ? 'mine' : device;
					}
				} },
				{ key: 'name', value: 'event' },
				{ key: 'product', customValue: ({ endpoint, productIdOrSlug }) => endpoint === 'product' ? productIdOrSlug : undefined },
				{ key: 'onEvent', defaultValue: (data) => {
					helpers.onSuccess({ status: this.status.bind(this), message: 'new event' });

					this.send({
						event: data.name,
						payload: data.data,
						published_at: data.published_at,
						device: data.coreid || data.core_id || data.device_id
					});
				} }
			],
			mandatoryArguments: [
				{ key: 'product', label: 'productIdOrSlug', when: ({ endpoint }) => endpoint === 'product' }
			],
			validValues: { endpoint: ['user', 'product'] },
			runOnLoad: true,
			info: {
				status: 'setting up stream'
			},
			error: {
				status: 'failed to set up stream',
				onRuntime: 'Failed to set up stream'
			}
		});
	}

	RED.nodes.registerType('particle-cloud-subscribe', ParticleSubscribeNode);

};
