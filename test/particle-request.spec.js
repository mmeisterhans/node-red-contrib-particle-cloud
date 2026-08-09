'use strict';

const assert = require('node:assert/strict');

const {
	normalizeParticleApiHeaders,
	normalizeParticleApiMethod,
	normalizeParticleApiQuery,
	normalizeParticleApiUrl
} = require('../src/particle-request');

describe('Particle API request validation', () => {
	it('normalizes relative API paths and method casing', () => {
		assert.equal(normalizeParticleApiUrl('v1/devices?arg=value'), 'https://api.particle.io/v1/devices?arg=value');
		assert.equal(normalizeParticleApiUrl('/v1/devices'), 'https://api.particle.io/v1/devices');
		assert.equal(normalizeParticleApiMethod('POST'), 'post');
		assert.equal(normalizeParticleApiMethod('PATCH'), 'patch');
	});

	it('rejects URLs that could send credentials outside the Particle API path', () => {
		const invalidUrls = [
			'https://example.com/steal',
			'//example.com/steal',
			'../steal',
			'v1/%2e%2e/steal',
			'v1/%252e%252e/steal',
			'v1\\..\\steal',
			'\\\\example.com\\steal',
			'v1/devices#fragment',
			'%'
		];

		invalidUrls.forEach((url) => {
			assert.throws(() => normalizeParticleApiUrl(url), /Particle API URL/);
		});
	});

	it('rejects unsupported HTTP methods', () => {
		assert.throws(() => normalizeParticleApiMethod('HEAD'), /Unsupported/);
		assert.throws(() => normalizeParticleApiMethod('TRACE'), /Unsupported/);
		assert.throws(() => normalizeParticleApiMethod(''), /Unsupported/);
	});

	it('normalizes scalar and array query parameters', () => {
		assert.deepEqual(normalizeParticleApiQuery({
			page: 2,
			groups: ['alpha', 'beta'],
			archived: false
		}), {
			page: 2,
			groups: ['alpha', 'beta'],
			archived: false
		});
		assert.equal(normalizeParticleApiQuery(undefined), undefined);
	});

	it('rejects malformed query parameters', () => {
		assert.throws(() => normalizeParticleApiQuery('page=2'), /query must be an object/);
		assert.throws(() => normalizeParticleApiQuery({ page: null }), /query parameter/);
		assert.throws(() => normalizeParticleApiQuery({ nested: { value: true } }), /query parameter/);
		assert.throws(() => normalizeParticleApiQuery({ groups: [] }), /query parameter/);
	});

	it('normalizes safe request headers and rejects managed headers', () => {
		assert.deepEqual(normalizeParticleApiHeaders({
			Accept: 'text/csv',
			'X-Page': 2
		}), {
			Accept: 'text/csv',
			'X-Page': '2'
		});

		['Authorization', 'Host', 'Content-Length', 'Proxy-Authorization'].forEach((name) => {
			assert.throws(() => normalizeParticleApiHeaders({ [name]: 'value' }), /managed by this node/);
		});
		assert.throws(() => normalizeParticleApiHeaders({ 'Bad Header': 'value' }), /header name/);
		assert.throws(() => normalizeParticleApiHeaders({ Accept: 'text/csv\r\nX-Bad: value' }), /header value/);
	});
});