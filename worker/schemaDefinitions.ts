// SHA-256 fingerprints of the explicit triggers and UNIQUE indexes in schema.sql.
// The contract unit test requires the manifest to match schema.sql, and the
// Worker runtime tests verify it against the actual ordered D1 migrations.
// Formatting whitespace, SQL comments, IF NOT EXISTS and the final
// semicolon are ignored. Other rewrites deliberately require review.
export const SCHEMA_DEFINITION_SHA256: Readonly<Record<string, string>> = {
  idx_credit_transactions_one_topup_per_order: 'cb07f580f3c383b972a832a6eb5272409265de253ed4ffe27a345ad57265488e',
  idx_credit_transactions_one_debit_per_request: 'dbe0678a6657917b3f70284f94fc4d57a647ee7fc41ddc5879bb30a12effeae1',
  gallery_legacy_pending: 'dac36b532adae00e38693b0f225b37d2f0d7716ff8b26d4da716cf9a3e9e3b14',
  idx_private_project_pending_owner: 'd7131d04ad93e8afcaeb91ab460ec9b7ca9c1fce8f9ba14ed36343a532f54a75',
  idx_private_project_current: '7262ecb545e4ef8c1782707342e64089fb9544d4cb9b27b5422bbebaf9b66bb1',
  idx_private_project_saved_revision: 'd5e2f654b1609f01670c96cc6ee499aa31de16b4757cc0e9204d81ac0b112450',
  share_budget_daily_admit: '9856bab4cfe7e555bec5fe134b99ef21eb64482d1c91dd42fce5bc38a7734936',
  share_budget_daily_publish: '6b64761e91e234fb5d554622e250468339c8229fe1431fc0951a488f3e42f370',
  share_budget_published_insert: 'f9eef07e9d191632346157df254aa8b89e9450323c0b02bf757f9e1a4ce14ab0',
  share_budget_published_update: '7ba3c16908a3aeb01fe9d4a30a69da4230e277dfd68e48b4fdc6485c3d9d4523',
  share_budget_published_delete: '4bb761a21bb3073473e2c6a8bb42f1a506c24ae2d1e37d9e8347a3d34a5e1f74',
  share_budget_attempt_insert: '8b0d1ca5768ca5cb31703d695d438f863ddd81af6fa4ee4e0530da5fb931aec9',
  share_budget_attempt_update: '9f4c2122e84364264f852cab30659b159c6e2ae04c97605d35010a1b21f26af6',
  share_budget_attempt_delete: 'df61b92e9374dedcfc64dd5a778bbfa98e57e37e1b5f3296c213f8cc49a9a7ae',
  private_budget_uncertain_insert: '7186171e95b01208bc39493c125d9968889c9c5449b0c081dc86672b8072f234',
  private_budget_uncertain_delete: 'cd2c6f8146215cfc40a99444cc8ea1b097992371d02a229637fb11c88e6157e4',
  private_budget_track_insert: 'ac8242a5fe05412d77b55367c4b828838a8ffd69161975246cbe91b6c78bce40',
  private_budget_admit: '76c22d78ed2e7573e9290cdd34a608af435ca1e90c84d8b92df3818debda71fc',
  private_budget_track_size: '0f1d296ee12f198141b3009406f06ff8e7ef608e2dc9cc4a4f1dccf3e449d269',
  private_budget_uncertain_retirement: 'f98815927e9e3768cb99bb0aaa7ad78f530e218076d52cf44dae9fe931f541fc',
  private_budget_track_delete: '3463e8fc5a6f9510d735abbeba457b45d67afeba02a369ec748a472915da9490',
  private_ops_garbage_insert: 'cbdf9e72e72de927faf6ddf80086dcc6a2cf2f784990402c54e10301a6faac7c',
  private_ops_garbage_retire: '9f43d1348b2bfa753bfa31083ec073b86da567fd213c7c2fd75d0d1088eb54c1',
  private_alert_dispatch_claim: 'ea4fb8b37803d9903dff20ff20c750b16bcfbfbef1ff2da34f2e8a0d91e2a0df',
  private_ops_invalidate_bad_ledger: '5b473df8abdaf590b0a18e2c5fb66c3b3cb96bbd3825067803a237566a6dd4ce',
  private_debt_release_guard: '067badab524d988e24a174dd6df75d27c1c6cf44b1e7d51eb13990cbd84b0616',
  private_debt_release_apply: '6f9af7e7956690b09cdeb87b35f928326cd81d5a0cb48a031b75ff5aec9b476f',
  private_debt_release_no_update: '6e06d1611e9723b1ebc259a558d307f87e9c88c8a93583df0b80d74613898f35',
  private_debt_release_no_delete: '64efb635d903e5932db1f48e85e81a06e751a916c8da8ee443f582e9a32e93d9',
  billing_risk_queue: '6e22d968008bb4d73e7acec79c06dee0ea8b010244c26fc1b382f4dc5f275f5b',
  billing_risk_events_no_update: '470f6c2193cb5783614bec19dc5a17c9ba50f0a2803d13bd5e244c50c6ee38b4',
  billing_risk_events_no_delete: '4dc91d0efb230db336f950053c4294c8be088cd3d6bf43d1bae5540070c5c5dc',
  billing_risk_review_exists: '14e4d6c4cbfad40b5d66571041a167397af67c66a73cacf6f1b95aed5d033198',
  billing_risk_reviews_no_update: 'a283fd2fc31d9c8debdff69a00c8279cb9940ebc94f487122bd30e3ce21819ef',
  billing_risk_reviews_no_delete: 'dff05e9602a6da5f865ad0f45023334703665c8ebfe8f0a7623d3811adb3c44b',
  account_closure_from_clerk: 'de3a482dda5ca20c3d5aa73288cf328018700fb25285d56098116992f412cb59',
  account_closure_request_no_update: 'f13db6cb972b02ef4fbd3e1c1d548c3f265fd634cb5538a3224cb50e0742a4c2',
  account_closure_request_no_delete: 'b9605b33d9848a9150e331ffff81db53a05403eaaf067fb98b620e1b3d22cade',
  clerk_deleted_event_no_update: '110dd67d9892c0d2cd750862001a5c51fe4019c2a131c52c0729d871c89cf164',
  clerk_deleted_event_no_delete: '2398ba283a7614abae03ff127703001dce37d209293f490420bf5d8c6cd08551',
  account_closure_guard_1: '881ab78c729d564f691bb8b98ef5899fcd8d63ad3a38b97de6064cd302261d11',
  account_closure_guard_2: 'd2a236039982eeb4ff25dd280ca6f67000dc9b6123f240b82c60b1b3c6c2e674',
  account_closure_guard_3: '4505f2739a508ed9b422267dcf5768d93ae43192a19b9bdb4adcec15d4d1958b',
  account_closure_guard_4: 'ffcfa049a0e69d23747202916ef3c61b304f5daad9394557d64d709437d2209b',
  account_closure_guard_5: '13ab209e8e6739de0c73e871ee3e08aa57c1495d83a5c2a4526f61a26bfcd005',
  account_closure_guard_6: 'ef0885a9a1a38335b898491348301e34e75b79d833ddc76d69d5cf80122dbe52',
  account_closure_guard_7: '78a70b884e31645884c27760336c60c092f7635a78dcac5c2a13184790f20e7e',
  account_closure_guard_8: '6fab64b75ff0452042d2a3f4c209a5ededd6bafa230351d0daffe40479c1447a',
  account_closure_guard_9: '378d6de35a75b7fc9e2970b7dd6e9b31318d44959d3c32b39c46dd46a324c52d',
  account_closure_guard_10: 'e6621a46a974aa4191de3cb31930449f707d20f248cf49c9b7da1625a914b651',
  account_closure_guard_11: 'd115beb4b65f085b13a6176a466758e4fc2f316e657032e83504e6dc300073a1',
  account_closure_guard_12: '8d862b8638621c1d4010d5ab7d6e84b7c77affbb8b015d006c57001f6423a1e5',
  account_closure_guard_13: '163aabe85a34fa0c76e4bbb7e7842fd8920280ec01aacd36d651bced4ea6e597',
  account_closure_guard_14: '71e389f3f254bc44c15a58a389315fc44e408044b496462e61d9672cd874c6b9',
  account_closure_guard_share_attempt: 'a144a27951700e7eecc97ff04c4056424a78324a0eb029170f94e527723ac86f',
  account_closure_capture_private: 'f34086d560648dfe8ae136504bffec4f0b6fd463bf18e6ccec675621d5c7f35b',
  account_closure_capture_public_attempt: '9ed06ab88065166533c101380ce5a53049c5cc46554a3a0b5310011855a921df',
};

export function canonicalSchemaSql(sql: string): string {
  // Preserve quoted literals and identifiers, and multi-character operators.
  // Never lowercase or strip whitespace inside a quoted value.
  return (sql.trim().replace(/;$/, '').match(/'(?:''|[^'])*'|"(?:""|[^"])*"|--[^\n]*|\/\*[\s\S]*?\*\/|[A-Za-z_][A-Za-z0-9_]*|\d+|[<>!=]=|<>|\S/g) ?? [])
    // Ignore whole comment tokens, never text inside a quoted literal. A
    // line comment that swallows SQL still changes the remaining tokens.
    .filter(token => !token.startsWith('--') && !token.startsWith('/*'))
    .join(' ').replace(/^CREATE (TRIGGER|UNIQUE INDEX) IF NOT EXISTS /, 'CREATE $1 ');
}

export async function schemaDefinitionFingerprint(sql: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalSchemaSql(sql)));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
