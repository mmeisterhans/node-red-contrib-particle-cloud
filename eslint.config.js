'use strict';

const { defineConfig } = require('eslint/config');

module.exports = defineConfig([
	{
		files: ['**/*.js'],
		ignores: ['node_modules/**'],
		languageOptions: {
			ecmaVersion: 2022,
			sourceType: 'commonjs',
			globals: {
				Buffer: 'readonly',
				URL: 'readonly',
				clearTimeout: 'readonly',
				console: 'readonly',
				module: 'readonly',
				process: 'readonly',
				require: 'readonly',
				setImmediate: 'readonly',
				setTimeout: 'readonly'
			}
		},
		linterOptions: {
			reportUnusedDisableDirectives: 'error'
		},
		rules: {
			'no-undef': 'error',
			'no-unused-vars': ['error', { args: 'none' }]
		}
	},
	{
		files: ['nodes/config/helpers.js'],
		languageOptions: {
			globals: {
				$: 'readonly',
				RED: 'readonly'
			}
		}
	},
	{
		files: ['test/**/*.js'],
		languageOptions: {
			globals: {
				beforeEach: 'readonly',
				afterEach: 'readonly',
				describe: 'readonly',
				it: 'readonly'
			}
		}
	}
]);