/**
 * Centralized Legal, Operator Identity, Policy Versioning & Age Eligibility Configuration
 *
 * Owner-configurable via environment variables. Never invents unconfirmed
 * business registration numbers, addresses, phone numbers, or GSTINs.
 */

const TERMS_VERSION = "2026-11-26-v3.0";
const PRIVACY_VERSION = "2026-11-26-v3.0";
const CHECKOUT_TERMS_VERSION = "2026-11-26-v1.0";
const EFFECTIVE_DATE = "2026-11-26";

const AGE_ELIGIBILITY = Object.freeze({
  enabled: true,
  minimumAge: 18,
  selfDeclarationRequired: true
});

function getOperatorIdentity(env = process.env) {
  const operatorName = String(env.LEGAL_OPERATOR_NAME || "").trim() || null;
  const businessStructure = String(env.LEGAL_BUSINESS_STRUCTURE || "Independently operated by an individual").trim();
  const correspondenceAddress = String(env.LEGAL_ADDRESS || "").trim() || null;
  const country = "India";
  const website = "https://jobxapply.netlify.app";
  const brandName = "MissionHouse";
  const supportChannel = "Email";
  const supportEmail = String(env.SUPPORT_EMAIL || "missionhousehq@gmail.com").trim();
  const supportPhone = String(env.LEGAL_SUPPORT_PHONE || "").trim() || null;
  const supportHours = String(env.LEGAL_SUPPORT_HOURS || "Monday–Saturday, 10 AM–6 PM IST").trim();
  const complaintContact = "MissionHouse Support";
  const complaintAcknowledgeWindow = "Within 48 hours";
  const grievanceContactName = String(env.LEGAL_GRIEVANCE_NAME || "").trim() || null;
  const grievanceEmail = String(env.LEGAL_GRIEVANCE_EMAIL || supportEmail).trim();
  const governingLaw = "India";
  const jurisdictionCity = String(env.LEGAL_GOVERNING_CITY || "").trim() || null;
  const taxRegistrationStatus = String(env.LEGAL_GST_STATUS || "Unconfirmed — Subject to Owner / CA Review").trim();

  const missingOwnerDisclosures = [];
  if (!operatorName) missingOwnerDisclosures.push("LEGAL_OPERATOR_NAME");
  if (!correspondenceAddress) missingOwnerDisclosures.push("LEGAL_ADDRESS");
  if (!supportPhone) missingOwnerDisclosures.push("LEGAL_SUPPORT_PHONE");
  if (!grievanceContactName) missingOwnerDisclosures.push("LEGAL_GRIEVANCE_NAME");
  if (!jurisdictionCity) missingOwnerDisclosures.push("LEGAL_GOVERNING_CITY");

  return {
    productName: "JobXApply",
    brandName,
    website,
    operatorName,
    businessStructure,
    correspondenceAddress,
    country,
    supportChannel,
    supportEmail,
    supportPhone,
    supportHours,
    complaintContact,
    complaintAcknowledgeWindow,
    grievanceContactName,
    grievanceEmail,
    governingLaw,
    jurisdictionCity,
    taxRegistrationStatus,
    missingOwnerDisclosures
  };
}

function getPublicLegalConfig() {
  const op = getOperatorIdentity();
  return {
    ok: true,
    termsVersion: TERMS_VERSION,
    privacyVersion: PRIVACY_VERSION,
    checkoutTermsVersion: CHECKOUT_TERMS_VERSION,
    effectiveDate: EFFECTIVE_DATE,
    ageEligibility: AGE_ELIGIBILITY,
    operator: op
  };
}

module.exports = {
  TERMS_VERSION,
  PRIVACY_VERSION,
  CHECKOUT_TERMS_VERSION,
  EFFECTIVE_DATE,
  AGE_ELIGIBILITY,
  getOperatorIdentity,
  getPublicLegalConfig
};
