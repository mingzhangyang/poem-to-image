// Stable entry point for Worker database operations. Domain modules depend on
// each other directly, never on this barrel; keep transactional workflows intact.
export {
  ensureUser,
  getBalance,
  getTransactionHistory,
  type CreditAccount,
  type CreditTransaction,
  type TransactionHistoryItem,
} from './db/accounts';
export {
  getStripeOrderBySessionId,
  listUnsettledStripeOrders,
  markStripeOrderChecked,
  createPendingStripeOrder,
  markStripeOrderNeedsReview,
  markStripeOrderPaymentConfirmed,
  recordBillingReview,
  fulfillStripeOrder,
  type Order,
  type PendingStripeOrderInput,
  type StripeFulfillmentResult,
} from './db/stripeOrders';
export {
  DuplicateGenerationRequestError,
  InsufficientCreditsError,
  reserveGeneration,
  finalizeGenerationSuccess,
  finalizeGenerationFailure,
  type GenerationRequest,
} from './db/generation';
export {
  consumeRateLimit,
  pruneExpiredRateLimits,
  type RateLimitResult,
} from './db/rateLimits';
export { getOperationalHealth, type OperationalHealth } from './db/operationalHealth';
export {
  listUserTemplates,
  createUserTemplate,
  deleteUserTemplate,
  renameUserTemplate,
  type CloudTemplateRow,
} from './db/customTemplates';

export { getCreatorEntitlements } from './db/creatorEntitlements';
