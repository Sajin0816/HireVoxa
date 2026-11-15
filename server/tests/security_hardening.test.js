import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../src/server.js';
import { inMemoryStore } from '../src/services/inMemoryStore.js';
import { createMongoRateLimiter } from '../src/middleware/rateLimiter.js';
import { querySanitizer } from '../src/middleware/querySanitizer.js';

const JWT_SECRET = process.env.JWT_SECRET || 'hirevoxa_jwt_secret_dev_2026';

describe('Security Hardening Suite (H1, H2, H3)', () => {
  describe('H3: NoSQL Query & Body Sanitization Middleware', () => {
    test('strips keys starting with $ from request body', () => {
      const req = {
        body: {
          username: 'valid_user',
          $gt: '',
          $where: 'sleep(5000)',
          nested: {
            safe: 123,
            $ne: null
          }
        },
        query: {},
        params: {}
      };
      const res = {};
      let called = false;
      querySanitizer(req, res, () => { called = true; });

      assert.equal(called, true);
      assert.equal(req.body.username, 'valid_user');
      assert.equal(req.body.$gt, undefined);
      assert.equal(req.body.$where, undefined);
      assert.equal(req.body.nested.safe, 123);
      assert.equal(req.body.nested.$ne, undefined);
    });

    test('strips keys with dot-notation from request query and params', () => {
      const req = {
        body: {},
        query: {
          'user.role': 'admin',
          search: 'engineer'
        },
        params: {}
      };
      let called = false;
      querySanitizer(req, {}, () => { called = true; });

      assert.equal(called, true);
      assert.equal(req.query['user.role'], undefined);
      assert.equal(req.query.search, 'engineer');
    });
  });

  describe('H2: JWT Revocation via tokenVersion', () => {
    const testUserId = 'usr-sec-tokenversion-01';

    beforeEach(() => {
      // Setup test user in inMemoryStore
      if (!inMemoryStore.users) inMemoryStore.users = [];
      const existing = inMemoryStore.users.find(u => u._id === testUserId || u.id === testUserId);
      if (existing) {
        existing.tokenVersion = 2; // Incremented version
        existing.status = 'active';
      } else {
        inMemoryStore.users.push({
          _id: testUserId,
          id: testUserId,
          email: 'revocation_test@gitnexus.dev',
          role: 'candidate',
          tokenVersion: 2,
          status: 'active'
        });
      }
    });

    test('rejects token with older tokenVersion (version 1 vs user version 2) with 401', async () => {
      const staleToken = jwt.sign(
        { id: testUserId, email: 'revocation_test@gitnexus.dev', role: 'candidate', tokenVersion: 1 },
        JWT_SECRET,
        { expiresIn: '1h' }
      );

      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${staleToken}`);

      assert.equal(res.status, 401);
      assert.equal(res.body.success, false);
      assert.match(res.body.error, /Session has been revoked/i);
    });

    test('accepts token matching current tokenVersion (version 2)', async () => {
      const validToken = jwt.sign(
        { id: testUserId, email: 'revocation_test@gitnexus.dev', role: 'candidate', tokenVersion: 2 },
        JWT_SECRET,
        { expiresIn: '1h' }
      );

      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${validToken}`);

      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);
    });
  });

  describe('H1: Rate Limiting Enforcement', () => {
    test('blocks requests when threshold is exceeded', async () => {
      process.env.TEST_RATE_LIMIT = '1';
      const limiter = createMongoRateLimiter({
        prefix: 'test_sec_limit',
        max: 3,
        windowMs: 60000,
        message: 'Rate limit test hit'
      });

      const req = {
        headers: { 'x-forwarded-for': '192.168.1.99' },
        ip: '192.168.1.99',
        method: 'POST'
      };

      let statusResult = null;
      let bodyResult = null;
      const res = {
        setHeader: () => {},
        status: (code) => {
          statusResult = code;
          return {
            json: (b) => { bodyResult = b; }
          };
        }
      };

      // Calls 1, 2, 3 should pass
      for (let i = 0; i < 3; i++) {
        let called = false;
        await limiter(req, res, () => { called = true; });
        assert.equal(called, true, `Attempt ${i + 1} should succeed`);
      }

      // Call 4 should be blocked with 429
      let fourthCalled = false;
      await limiter(req, res, () => { fourthCalled = true; });
      assert.equal(fourthCalled, false, 'Attempt 4 should not pass next()');
      assert.equal(statusResult, 429);
      assert.equal(bodyResult.success, false);
      assert.match(bodyResult.error, /Rate limit test hit/);

      delete process.env.TEST_RATE_LIMIT;
    });
  });
});
