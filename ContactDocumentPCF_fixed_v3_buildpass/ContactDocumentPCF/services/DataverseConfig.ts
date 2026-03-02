export const DV_CASE = {
  table : "mcg_casehousehold",

  col : {
    id : "mcg_casehouseholdid",
    caseLookup: "_mcg_case_value",                // lookup to incident
    contactLookup: "_mcg_contact_value",          // lookup to contact
    relationship: "_mcg_relationshiprole_value",  // lookup to relationship table
    statecode: "statecode",
    createdon: "createdon",
  },
};

// Service Request ↔ Contact association table
export const DV_SR = {
  table: "mcg_srcontact",

  col: {
    id: "mcg_srcontactid",
    serviceRequestLookup: "_mcg_servicerequest_value", // lookup to mcg_servicerequest
    contactLookup: "_mcg_contact_value",               // lookup to contact
    verified: "mcg_verified",
    createdon: "createdon",
    statecode: "statecode",
  },
};

// Referral ↔ Contact association table (same table as DV_SR)
export const DV_REF = {
  table: "mcg_srcontact",

  col: {
    id: "mcg_srcontactid",
    referralLookup: "_mcg_referral_value", // lookup to mcg_referral
    contactLookup: "_mcg_contact_value",   // lookup to contact
    verified: "mcg_verified",
    createdon: "createdon",
    statecode: "statecode",
  },
};

export const DV = {
  table: "mcg_documentextension",

  col: {
    id: "mcg_documentextensionid",
    name: "mcg_name",
    category: "mcg_uploaddocumentcategory",
    subcategory: "mcg_uploaddocumentsubcategory",
    documentLink: "mcg_documentlink",
    contact: "_mcg_contact_value",
    caseLookup: "_mcg_case_value",
    serviceRequestLookup: "_mcg_servicerequest_value",
    referralLookup: "_mcg_referral_value",

    comments: "mcg_comments",
    associatedCasesText: "mcg_associatedcases___FILL_IF_EXISTS___",

    expiryDate: "mcg_expireddate",
    fileType: "mcg_filetype___FILL_IF_EXISTS___",
    documentStatus: "mcg_documentstatus___FILL_IF_EXISTS___",

    // Conditional field for Verifications > Birth Certificate
    childCitizenship: "mcg_childcitizenship",

    statecode: "statecode",
    modifiedon: "modifiedon",
    modifiedby: "modifiedby",
    createdon: "createdon",
  },

  

  // ✅ keep document status as option set choices
  choices: {
    documentStatus: [
      { label: "Active", value: 100000000 },
      { label: "Added in Error", value: 100000001 },
      { label: "Expired", value: 100000002 },
    ],
  },

  // ✅ categories/subcategories are strings
  categoryMapOrder: [
    "ACCU",
    "Activities",
    "Assets",
    "Consents/Authorizations",
    "Expenses",
    "Fiscal/Invoices",
    "General",
    "Identification",
    "Income",
    "Intake",
    "Referrals",
    "Retirement/Insurance/Estates",
    "Triage",
    "Verifications",
  ],

  // ✅ IMPORTANT: type it as Record<string, string[]>
  categoryMap: {
    ACCU: ["I&D Form", "Unable to Contact Letter", "LHSR", "MPRA", "SMILE Referral Form", "MCO Referral"],
    Activities: ["Activities"],
    Assets: [
      "Bonds",
      "Cash",
      "Certificates of Deposit",
      "Checking Accounts",
      "Money Market Accounts",
      "Mutual Funds",
      "Other (ie. Trust, Inheritance)",
      "Property-Non Primary Residence",
      "Savings Accounts",
      "Stocks",
      "Value of IRA/Keogh/Annuities",
      "Value of Primary Vehicle",
      "Value of Secondary Vehicle",
    ],
    "Consents/Authorizations": ["Notice of Privacy Practice"],
    Expenses: ["Child Support", "Expense","Hospital or Medical Bills","Medication Costs","Other Medical Receipts"],
    "Fiscal/Invoices": ["Fiscal/Invoices"],
    General: ["Contact Document"],
    Identification: ["Proof of Address"],
    Intake: ["Applications"],
    Referrals: ["Referrals"],
    "Retirement/Insurance/Estates": [
      "Annuity/Pension",
      "Death Benefits",
      "Disability Insurance Payment",
      "Inheritance",
      "Insurance Benefits",
      "Railroad Retirement",
      "Soc.Sec.Survivor Benefit",
      "Soc.Sec.Retirement",
      "Trust Fund Payment",
    ],
    Triage: ["Intake Application"],
    Verifications: [
      "Birth Certificate",
      "Driver’s License",
      "Identification Card",
      "Immigration Document",
      "Lease",
      "Letter from Landlord",
      "Passport",
      "Proof of Address",
      "Proof of Child Care Expenses",
      "Proof of Disability",
      "Proof of Enrollment",
      "Proof of Identity",
      "Social Security Card",
      "Tax Identification Card",
      "Utilities",
    ],
    Income: [
      "Proof of Earned Income",
      "Proof of Unearned Income",
      "Affidavit",
      "Alimony",
      "Award letter",
      "Bank Statement",
      "Capital Gains",
      "Child Support",
      "Commissions",
      "Criminal Injury-Comp Board",
      "Education Loans/Stipends",
      "Gift from Family/Friends",
      "Home Care Reimbursements",
      "Investments (Dividents)",
      "Job Offer Letter",
      "Military Documents",
      "On the Job Training",
      "Paystub",
      "Rental Income",
      "Reverse Mortgage",
      "SSDI",
      "SSI/Disability",
      "Self-Declaration",
      "Self-Employment",
      "Tax Returns",
      "W-2",
    ],
  } as Record<string, string[]>,

  uploadCustomApiName: "mcg_UploadContactDocumentV2",

  uploadApiParams: {
    contactId: "ContactId",
    fileName: "FileName",
    fileCategory: "FileCategory",
    fileSubCategory: "FileSubCategory",
    expiryDate: "ExpiryDate", 
    fileBytesBase64: "FileBytesBase64",
    comments: "Comments",
    verifiedDocument: "VerifiedDocument",
    entityName: "EntityName",
    entityId: "EntityId",
  },
};
