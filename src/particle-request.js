'use strict';

const PARTICLE_API_ORIGIN = 'https://api.particle.io';
const PARTICLE_API_BASE = `${PARTICLE_API_ORIGIN}/`;
const SUPPORTED_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete']);
const FORBIDDEN_HEADERS = new Set([
	'authorization',
	'connection',
	'content-length',
	'host',
	'proxy-authorization',
	'transfer-encoding'
]);

function isPlainObject(value) {
	if (value === null || typeof value !== 'object' || Array.isArray(value)) {
		return false;
	}

	const prototype = Object.getPrototypeOf(value);
	return prototype === Object.prototype || prototype === null;
}

function decodePathSegment(value) {
	let decoded = value;

	for (let count = 0; count < 5; count += 1) {
		let next;

		try {
			next = decodeURIComponent(decoded);
		} catch (error) {
			throw new Error('Particle API URL contains invalid encoding', { cause: error });
		}

		if (next === decoded) {
			break;
		}

		decoded = next;
	}

	return decoded;
}

function normalizeParticleApiUrl(value) {
	if (typeof value !== 'string' || value.trim() === '') {
		throw new Error('Particle API URL must be a relative path');
	}

	const path = value.trim();
	if (/^[a-z][a-z\d+.-]*:/i.test(path) || path.startsWith('//')) {
		throw new Error('Particle API URL must not be absolute');
	}
	if (path.includes('#')) {
		throw new Error('Particle API URL must not contain a fragment');
	}
	if (path.includes('\\')) {
		throw new Error('Particle API URL must not contain backslashes');
	}

	const pathOnly = path.split('?', 1)[0];
	const hasTraversal = pathOnly.split('/').some((segment) => {
		return decodePathSegment(segment).split(/[\\/]/).includes('..');
	});

	if (hasTraversal) {
		throw new Error('Particle API URL must not contain path traversal');
	}

	const url = new URL(path.replace(/^\/+/, ''), PARTICLE_API_BASE);
	if (url.origin !== PARTICLE_API_ORIGIN) {
		throw new Error('Particle API URL must resolve to api.particle.io');
	}

	return url.toString();
}

function normalizeParticleApiMethod(value) {
	if (typeof value !== 'string' || !SUPPORTED_METHODS.has(value.toLowerCase())) {
		throw new Error('Unsupported Particle API HTTP method');
	}

	return value.toLowerCase();
}

function normalizeParticleApiQuery(value) {
	if (value === undefined || value === null) {
		return undefined;
	}
	if (!isPlainObject(value)) {
		throw new TypeError('Particle API query must be an object');
	}

	const normalized = {};
	Object.entries(value).forEach(([key, entry]) => {
		if (!key) {
			throw new TypeError('Particle API query parameter names must not be empty');
		}

		const values = Array.isArray(entry) ? entry : [entry];
		if (values.length === 0 || values.some((item) => !['string', 'number', 'boolean'].includes(typeof item))) {
			throw new TypeError(`Invalid Particle API query parameter: ${key}`);
		}

		normalized[key] = Array.isArray(entry) ? values.slice() : entry;
	});

	return normalized;
}

function normalizeParticleApiHeaders(value) {
	if (value === undefined || value === null) {
		return undefined;
	}
	if (!isPlainObject(value)) {
		throw new TypeError('Particle API headers must be an object');
	}

	const normalized = {};
	Object.entries(value).forEach(([name, headerValue]) => {
		const key = name.trim();
		if (!key || !/^[!#$%&'*+.^_`|~\dA-Za-z-]+$/.test(key)) {
			throw new TypeError(`Invalid Particle API header name: ${name}`);
		}
		if (FORBIDDEN_HEADERS.has(key.toLowerCase())) {
			throw new TypeError(`Particle API header is managed by this node: ${key}`);
		}
		if (!['string', 'number', 'boolean'].includes(typeof headerValue)) {
			throw new TypeError(`Invalid Particle API header value: ${key}`);
		}
		if (/\r|\n/.test(String(headerValue))) {
			throw new TypeError(`Invalid Particle API header value: ${key}`);
		}

		normalized[key] = String(headerValue);
	});

	return normalized;
}

module.exports = {
	normalizeParticleApiHeaders,
	normalizeParticleApiMethod,
	normalizeParticleApiQuery,
	normalizeParticleApiUrl
};