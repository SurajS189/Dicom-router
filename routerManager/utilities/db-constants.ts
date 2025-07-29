
/**
 * @file  [db-constants.ts]
 * @description Centralized mapping of logical table identifiers to actual database table names.
 * @author Quest-Global
 */

export const TABLES = {
  ORG: 'tb_org',
  SITE: 'tb_site',
  TEMPLATE: 'tb_templates',
  MACROS: 'tb_macros',
  ROUTER: 'tb_router',
  ROUTER_USER_MAPPER: 'tb_router_user_mapper',
  USERS: 'tb_users',
  WORKLIST: 'tb_worklist',
  WORKLIST_HISTORY: 'tb_worklist_history',
  USERS_SITE_ROLE_MAPPER: 'tb_users_site_role_mapper',
  USERS_FAVOURITE_TEMPLATE_MAPPER: 'tb_users_favourite_template_mapper',
  REPORTS: 'tb_report',
  REPORT_VERSIONS: 'tb_report_version',
  REPORT_HISTORY: 'tb_report_history',
  TRANSCRIPTION: 'tb_transcription',
  TRANSCRIPTION_COST: 'tb_transcription_cost',
  ORG_TAT: 'tb_org_tat',
  LETTERHEAD: 'tb_letterhead',
  CONFIGURATION: 'tb_configuration',
  APP_PLANS: 'tb_app_plans',
  ORG_SUBSCRIPTIONS: 'tb_org_subscriptions',
  LLM_PRICING: 'tb_llm_pricing',
  MODE_COUNT: 'tb_mode_count',
  SHORT_URL: 'tb_short_url',
  USERS_DEVICE: 'tb_users_device',
  AUDIT: 'tb_audit',
  REPORT_SECTION_FORMAT: 'tb_report_section_format',
  SHORTCUTS: 'tb_shortcuts',
  SIGNATURE: 'tb_signature',
  INSURANCE: "tb_insurance",
  DOCTOR: "tb_doctor",
  PATIENT: "tb_patient",
  REFERRAL: "tb_referral",
  MEDICAL_HISTORY: "tb_medical_history",
  PATIENT_VISIT: "tb_patient_visit",
  DISCOUNT: "tb_discount",
  APPROVAL_AUTHORITY: "tb_approval_authority",
  PATIENT_DISCOUNT: "tb_patient_discount",
  PAYMENT_MODE: "tb_payment_mode",
  PATIENT_BILLS: "tb_patient_bills",
  EXAM_COST: "tb_exam_cost",
  PATIENT_VISIT_EXAM: "tb_patient_visit_exam",
  DOCUMENT: "tb_document"
};

export default { TABLES };
