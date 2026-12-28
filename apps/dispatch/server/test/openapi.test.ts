import { checkApiDocument } from '@agt/core/testing/checks';
import { createTestServer } from './helpers';

// What a signed-in member reads more of: articles, and the authors' pages.
checkApiDocument(createTestServer, (url) => url === '/api/articles' || url.startsWith('/api/articles/') || url.startsWith('/api/authors/'));
