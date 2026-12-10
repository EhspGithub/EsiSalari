-- ============================================================================
-- حقوق و دستمزد نسیم (Nasim Payroll System v1.32.0)
-- ساختار استاندارد پایگاه داده رابطه‌ای SQLite ویژه نسخه‌های نصبی ویندوز و موبایل
-- شامل تفکیک الگوی قرارداد از تاریخ تخصیص پرسنل، قراردادهای چندساله با تطبیق خودکار قوانین سالانه و تاریخچه مستقل قراردادهای پرسنلی
-- ============================================================================

PRAGMA foreign_keys = ON;

-- ۰. جدول سال‌های مالی (Fiscal Years) - قابل تفکیک از سال مبنای قوانین
CREATE TABLE IF NOT EXISTS fiscal_years (
    year INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    law_reference_year INTEGER NOT NULL,
    is_active INTEGER DEFAULT 1,
    is_default INTEGER DEFAULT 0,
    is_closed INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- ۱. جدول کارگاه‌ها و شرکت‌ها (Workshops / Companies)
CREATE TABLE IF NOT EXISTS workshops (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    department_subtitle TEXT,
    employer_name TEXT NOT NULL,
    national_id TEXT NOT NULL,
    social_security_code TEXT NOT NULL,
    economic_code TEXT,
    phone TEXT,
    address TEXT,
    logo_url TEXT,
    logo_file_name TEXT,
    stamp_signature_config_json TEXT,
    description TEXT,
    is_active INTEGER DEFAULT 1,
    is_seed_data INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- ۱-ب. جدول گروه‌های پرسنلی تعریف‌شده توسط کاربر (Employee Groups)
CREATE TABLE IF NOT EXISTS employee_groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT
);

-- ۲. جدول قراردادهای کاری (Employment Contract Templates)
CREATE TABLE IF NOT EXISTS contract_templates (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    method TEXT CHECK(method IN ('labor_law', 'custom_employer')) NOT NULL,
    pay_basis TEXT CHECK(pay_basis IN ('monthly', 'hourly')) DEFAULT 'monthly',
    contract_type TEXT CHECK(contract_type IN ('full_time', 'part_time', 'hourly', 'daily')) NOT NULL,
    reference_year INTEGER NOT NULL,
    valid_from TEXT,
    valid_to TEXT,
    is_active INTEGER DEFAULT 1,
    weekly_work_hours REAL DEFAULT 44.0,
    daily_work_hours REAL DEFAULT 7.3333,
    working_days_per_week INTEGER DEFAULT 6,
    working_days_list_json TEXT,
    is_weekly_work_hours_manual INTEGER DEFAULT 0,
    part_time_coefficient REAL DEFAULT 1.0,
    shift_pattern TEXT CHECK(shift_pattern IN ('fixed_morning', 'fixed_evening', 'fixed_night', 'rotating_morning_evening', 'rotating_morning_night', 'rotating_three_shifts')) DEFAULT 'fixed_morning',
    shift_rotation_type TEXT CHECK(shift_rotation_type IN ('fixed', 'morning_evening', 'three_shifts', 'night_combo')) DEFAULT 'fixed',
    requires_verified_shift_rotation INTEGER DEFAULT 1,
    hourly_rate INTEGER,
    base_monthly_salary INTEGER,
    seniority_monthly_salary INTEGER,
    housing_override INTEGER,
    grocery_override INTEGER,
    marriage_override INTEGER,
    item_rules_json TEXT,
    special_conditions TEXT,
    contract_body_text TEXT NOT NULL,
    description TEXT,
    is_seed_data INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- ۳. جدول پرسنل (Employees)
CREATE TABLE IF NOT EXISTS employees (
    id TEXT PRIMARY KEY,
    workshop_id TEXT NOT NULL,
    group_id TEXT,
    current_contract_id TEXT NOT NULL,
    contract_start_date TEXT NOT NULL,
    contract_end_date TEXT NOT NULL,
    personnel_code TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    father_name TEXT NOT NULL,
    national_code TEXT NOT NULL UNIQUE,
    id_number TEXT,
    birth_date TEXT,
    marital_status TEXT CHECK(marital_status IN ('single', 'married')) NOT NULL,
    children_count INTEGER DEFAULT 0,
    mobile TEXT,
    address TEXT,
    education_degree TEXT,
    study_field TEXT,
    job_title TEXT NOT NULL,
    department TEXT NOT NULL,
    hire_date TEXT NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT,
    employment_type TEXT CHECK(employment_type IN ('official', 'contractual', 'project', 'hourly')) NOT NULL,
    contract_type TEXT CHECK(contract_type IN ('full_time', 'part_time', 'hourly', 'daily')) NOT NULL,
    insurance_number TEXT,
    bank_card TEXT,
    bank_account TEXT,
    sheba_number TEXT,
    tax_exemption_status TEXT DEFAULT 'normal',
    insurance_status TEXT DEFAULT 'insured',
    previous_years_experience INTEGER DEFAULT 0,
    last_severance_base_date TEXT,
    has_payroll_history INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    is_seed_data INTEGER DEFAULT 0,
    description TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE RESTRICT,
    FOREIGN KEY (group_id) REFERENCES employee_groups(id) ON DELETE SET NULL,
    FOREIGN KEY (current_contract_id) REFERENCES contract_templates(id) ON DELETE RESTRICT
);

-- ۴. جدول تاریخچه و تخصیص قراردادهای پرسنل (Employee Contract Assignments & History)
CREATE TABLE IF NOT EXISTS employee_contract_history (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL,
    contract_id TEXT NOT NULL,
    contract_title TEXT NOT NULL,
    contract_code TEXT NOT NULL,
    workshop_id TEXT NOT NULL,
    workshop_name TEXT NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    status TEXT CHECK(status IN ('active', 'expired', 'replaced', 'terminated', 'cancelled')) NOT NULL,
    insurance_applied INTEGER DEFAULT 1,
    insurance_basis TEXT DEFAULT 'statutory',
    insurance_reason TEXT,
    cancelled_at TEXT,
    cancellation_reason TEXT,
    base_monthly_snapshot INTEGER,
    weekly_work_hours_snapshot REAL DEFAULT 44.0,
    shift_rotation_snapshot TEXT DEFAULT 'fixed',
    note TEXT,
    assigned_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE RESTRICT,
    FOREIGN KEY (contract_id) REFERENCES contract_templates(id) ON DELETE RESTRICT,
    FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_emp_contract_history_emp_dates
    ON employee_contract_history (employee_id, status, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_emp_contract_history_contract_id
    ON employee_contract_history (contract_id);

-- ۵. جدول قوانین و بخشنامه‌های سالانه (Annual Labor Laws - مرجع واحد)
CREATE TABLE IF NOT EXISTS annual_laws (
    year INTEGER PRIMARY KEY,
    min_daily_wage INTEGER NOT NULL,
    min_monthly_wage INTEGER NOT NULL,
    hourly_wage INTEGER NOT NULL,
    housing_allowance INTEGER NOT NULL,
    grocery_allowance INTEGER NOT NULL,
    marriage_allowance INTEGER NOT NULL,
    child_allowance_per_child INTEGER NOT NULL,
    daily_severance_base INTEGER NOT NULL,
    monthly_severance_base INTEGER NOT NULL,
    overtime_rate_percent REAL DEFAULT 40.0,
    night_shift_rate_percent REAL DEFAULT 35.0,
    friday_work_rate_percent REAL DEFAULT 40.0,
    shift_work_rate_percent REAL DEFAULT 15.0,
    mission_daily_min INTEGER NOT NULL,
    tax_exemption_monthly_ceiling INTEGER NOT NULL,
    worker_insurance_rate REAL DEFAULT 7.0,
    employer_insurance_rate REAL DEFAULT 20.0,
    unemployment_insurance_rate REAL DEFAULT 3.0,
    max_insured_daily_multiplier INTEGER DEFAULT 7,
    standard_daily_hours REAL DEFAULT 7.3333,
    source_reference TEXT,
    circular_number TEXT,
    effective_date TEXT,
    updated_at TEXT
);

-- ۶. جدول آیتم‌های حقوق و مزایا و کسورات
CREATE TABLE IF NOT EXISTS salary_item_configs (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    category TEXT CHECK(category IN ('earning', 'deduction')) DEFAULT 'earning',
    calc_type TEXT CHECK(calc_type IN ('monthly', 'daily', 'hourly', 'percentage', 'percent_of_item', 'formula', 'fixed', 'agreed')) NOT NULL,
    default_amount INTEGER DEFAULT 0,
    rate_percent REAL DEFAULT 0,
    reference_item_code TEXT,
    unit TEXT DEFAULT 'تومان',
    formula_expression TEXT,
    is_insurable INTEGER DEFAULT 1,
    is_taxable INTEGER DEFAULT 1,
    apply_part_time_coefficient INTEGER DEFAULT 0,
    apply_monthly_work_coefficient INTEGER DEFAULT 1,
    is_active INTEGER DEFAULT 1,
    is_editable INTEGER DEFAULT 1,
    is_statutory INTEGER DEFAULT 0,
    legal_reference TEXT,
    description TEXT
);

-- ۶-ب. جدول تنظیمات اختصاصی آیتم‌های حقوقی به تفکیک کارمند و بازه زمانی (ماه / تمام سال / بازه)
CREATE TABLE IF NOT EXISTS employee_salary_item_overrides (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL,
    item_code TEXT NOT NULL,
    scope_type TEXT CHECK(scope_type IN ('month', 'year', 'range')) NOT NULL,
    year INTEGER NOT NULL,
    month INTEGER,
    from_month INTEGER,
    to_month INTEGER,
    is_active INTEGER,
    custom_amount INTEGER,
    rate_percent REAL,
    is_insurable INTEGER,
    is_taxable INTEGER,
    apply_part_time_coefficient INTEGER,
    apply_monthly_work_coefficient INTEGER,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_by TEXT NOT NULL,
    FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
);

-- ۶-ج. جدول تاریخچه تغییرات تنظیمات حقوق و مزایا (Audit Log)
CREATE TABLE IF NOT EXISTS salary_settings_audit_logs (
    id TEXT PRIMARY KEY,
    timestamp TEXT DEFAULT CURRENT_TIMESTAMP,
    actor TEXT NOT NULL,
    target_scope_label TEXT NOT NULL,
    affected_employee_count INTEGER DEFAULT 0,
    time_scope_label TEXT NOT NULL,
    summary TEXT NOT NULL
);

-- ۷. جدول ثبت کارکرد ماهانه (Monthly Attendance Records)
CREATE TABLE IF NOT EXISTS attendance_records (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL,
    year INTEGER NOT NULL,
    month INTEGER NOT NULL,
    standard_month_days INTEGER DEFAULT 30,
    weekly_work_hours REAL,
    actual_work_days INTEGER NOT NULL,
    calculation_base_days INTEGER DEFAULT 30,
    monthly_duty_hours REAL,
    scheduled_work_hours REAL,
    actual_work_hours REAL NOT NULL,
    overtime_hours REAL DEFAULT 0,
    undertime_hours REAL DEFAULT 0,
    mission_days INTEGER DEFAULT 0,
    mission_hours REAL DEFAULT 0,
    mission_type TEXT CHECK(mission_type IN ('daily', 'hourly')) DEFAULT 'daily',
    paid_leave_days INTEGER DEFAULT 0,
    paid_leave_hours REAL DEFAULT 0,
    sick_leave_days INTEGER DEFAULT 0,
    sick_leave_hours REAL DEFAULT 0,
    unpaid_leave_days INTEGER DEFAULT 0,
    unpaid_leave_hours REAL DEFAULT 0,
    absence_days INTEGER DEFAULT 0,
    absence_hours REAL DEFAULT 0,
    official_holiday_days INTEGER DEFAULT 0,
    weekly_paid_fridays INTEGER DEFAULT 4,
    friday_work_days INTEGER DEFAULT 0,
    friday_work_hours REAL DEFAULT 0,
    night_work_hours REAL DEFAULT 0,
    shift_percent REAL DEFAULT 0,
    verified_shift_rotation INTEGER DEFAULT 1,
    employer_caused_deficit_hours REAL DEFAULT 0,
    employee_caused_deficit_hours REAL DEFAULT 0,
    approved_deficit_hours REAL DEFAULT 0,
    deductible_deficit_hours REAL DEFAULT 0,
    unapproved_deficit_hours REAL DEFAULT 0,
    manual_adjustment_reason TEXT,
    record_status TEXT CHECK(record_status IN ('draft', 'final')) DEFAULT 'draft',
    is_submitted INTEGER DEFAULT 0,
    submitted_at TEXT,
    revision_history_json TEXT,
    agreed_bonus INTEGER DEFAULT 0,
    other_benefits INTEGER DEFAULT 0,
    advance_payment INTEGER DEFAULT 0,
    loan_installment_deductions_json TEXT,
    other_deductions INTEGER DEFAULT 0,
    description TEXT,
    is_seed_data INTEGER DEFAULT 0,
    UNIQUE(employee_id, year, month),
    FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE RESTRICT
);

-- ۸. جدول مساعده‌ها و وام‌ها (Loans & Advances - با حفظ اسنپ‌شات پرسنل حتی پس از حذف/غیرفعال‌سازی کارمند)
CREATE TABLE IF NOT EXISTS employee_loans (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL,
    employee_name_snapshot TEXT,
    employee_personnel_code_snapshot TEXT,
    facility_type TEXT CHECK(facility_type IN ('loan', 'advance')) DEFAULT 'loan',
    title TEXT NOT NULL,
    total_amount INTEGER NOT NULL,
    payment_date TEXT,
    installments_count INTEGER NOT NULL,
    monthly_installment INTEGER NOT NULL,
    interval_months INTEGER DEFAULT 1,
    paid_installments INTEGER DEFAULT 0,
    total_deducted_amount INTEGER DEFAULT 0,
    total_forgiven_amount INTEGER DEFAULT 0,
    total_early_settled_amount INTEGER DEFAULT 0,
    remaining_amount INTEGER NOT NULL,
    start_year INTEGER NOT NULL,
    start_month INTEGER NOT NULL,
    first_installment_date TEXT,
    facility_status TEXT CHECK(facility_status IN ('active', 'settled', 'early_settled', 'forgiven')) DEFAULT 'active',
    early_settlement_json TEXT,
    description TEXT,
    is_active INTEGER DEFAULT 1,
    is_seed_data INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- ۸-ب. جدول اقساط هر مساعده یا وام (Loan Installment Schedule)
CREATE TABLE IF NOT EXISTS loan_installments (
    id TEXT PRIMARY KEY,
    loan_id TEXT NOT NULL,
    installment_number INTEGER NOT NULL,
    due_year INTEGER NOT NULL,
    due_month INTEGER NOT NULL,
    due_date TEXT NOT NULL,
    scheduled_amount INTEGER NOT NULL,
    deducted_amount INTEGER DEFAULT 0,
    forgiven_amount INTEGER DEFAULT 0,
    early_settled_amount INTEGER DEFAULT 0,
    remaining_amount INTEGER NOT NULL,
    status TEXT CHECK(status IN ('unpaid', 'pending_deduction', 'settled', 'partial', 'overdue')) DEFAULT 'unpaid',
    is_manually_adjusted INTEGER DEFAULT 0,
    UNIQUE(loan_id, installment_number),
    FOREIGN KEY (loan_id) REFERENCES employee_loans(id) ON DELETE CASCADE
);

-- ۸-ج. دفتر کل کسورات اقساط در دوره‌های حقوقی (Idempotent Per-Period Deduction Ledger)
CREATE TABLE IF NOT EXISTS installment_deduction_ledger (
    id TEXT PRIMARY KEY,
    loan_id TEXT NOT NULL,
    installment_id TEXT NOT NULL,
    period_key TEXT NOT NULL,
    year INTEGER NOT NULL,
    month INTEGER NOT NULL,
    payslip_id TEXT NOT NULL,
    previous_amount INTEGER DEFAULT 0,
    amount INTEGER NOT NULL,
    delta INTEGER NOT NULL,
    mode TEXT CHECK(mode IN ('final', 'revision', 'reversal')) NOT NULL,
    recorded_at TEXT DEFAULT CURRENT_TIMESTAMP,
    recorded_by TEXT NOT NULL,
    note TEXT,
    FOREIGN KEY (loan_id) REFERENCES employee_loans(id) ON DELETE CASCADE,
    FOREIGN KEY (installment_id) REFERENCES loan_installments(id) ON DELETE CASCADE
);

-- ۸-د. جدول بخشودگی‌های ثبت‌شده روی تسهیلات (Loan Forgiveness Records)
CREATE TABLE IF NOT EXISTS loan_forgiveness_records (
    id TEXT PRIMARY KEY,
    loan_id TEXT NOT NULL,
    forgiveness_date TEXT NOT NULL,
    amount INTEGER NOT NULL,
    reason TEXT NOT NULL,
    recorded_by TEXT NOT NULL,
    recorded_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (loan_id) REFERENCES employee_loans(id) ON DELETE CASCADE
);

-- ۸-هـ. جدول تاریخچه تغییرات تسهیلات (Loan Audit History)
CREATE TABLE IF NOT EXISTS loan_history_entries (
    id TEXT PRIMARY KEY,
    loan_id TEXT NOT NULL,
    timestamp TEXT DEFAULT CURRENT_TIMESTAMP,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    summary TEXT NOT NULL,
    amount_delta INTEGER,
    reason TEXT,
    FOREIGN KEY (loan_id) REFERENCES employee_loans(id) ON DELETE CASCADE
);

-- ۹. جدول فیش‌های حقوقی قطعی و تغییرناپذیر (Finalized Immutable Payslips)
CREATE TABLE IF NOT EXISTS payslips (
    id TEXT PRIMARY KEY,
    payslip_number TEXT NOT NULL UNIQUE,
    employee_id TEXT NOT NULL,
    workshop_id TEXT NOT NULL,
    contract_id TEXT,
    year INTEGER NOT NULL,
    month INTEGER NOT NULL,
    issue_date TEXT NOT NULL,
    weekly_work_hours REAL DEFAULT 44.0,
    part_time_coefficient REAL DEFAULT 1.0,
    monthly_work_coefficient REAL DEFAULT 1.0,
    final_coefficient REAL DEFAULT 1.0,
    gross_salary INTEGER NOT NULL,
    insurable_amount INTEGER NOT NULL,
    taxable_amount INTEGER NOT NULL,
    worker_insurance INTEGER NOT NULL,
    employer_insurance INTEGER NOT NULL,
    unemployment_insurance INTEGER NOT NULL,
    tax_amount INTEGER NOT NULL,
    total_deductions INTEGER NOT NULL,
    net_payable INTEGER NOT NULL,
    net_in_words TEXT NOT NULL,
    items_json TEXT NOT NULL,
    deductions_json TEXT NOT NULL,
    snapshot_json TEXT NOT NULL,
    is_finalized INTEGER DEFAULT 1,
    is_seed_data INTEGER DEFAULT 0,
    finalized_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(employee_id, year, month),
    FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE RESTRICT,
    FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE RESTRICT
);

-- ۱۰. جدول تسویه‌حساب و سنوات پایان کار (End of Service Settlements - Article 24)
CREATE TABLE IF NOT EXISTS settlements (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    service_days INTEGER NOT NULL,
    service_years REAL NOT NULL,
    base_monthly_salary INTEGER NOT NULL,
    severance_pay INTEGER NOT NULL,
    eidi_pay INTEGER NOT NULL,
    unused_leave_days REAL DEFAULT 0,
    unused_leave_pay INTEGER NOT NULL,
    delayed_salary INTEGER DEFAULT 0,
    other_claims INTEGER DEFAULT 0,
    final_deductions INTEGER DEFAULT 0,
    net_settlement_payable INTEGER NOT NULL,
    is_seed_data INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE RESTRICT
);

-- ۱۱. جدول وضعیت مستقل پرداخت فیش‌های حقوقی (Payslip Payments - مستقل از صدور و نهایی‌سازی فیش)
CREATE TABLE IF NOT EXISTS payslip_payments (
    payslip_id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL,
    payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid')),
    paid_at_jalali TEXT,
    paid_amount INTEGER NOT NULL DEFAULT 0,
    recorded_at TEXT DEFAULT CURRENT_TIMESTAMP,
    recorded_by TEXT,
    note TEXT,
    FOREIGN KEY (payslip_id) REFERENCES payslips(id) ON DELETE CASCADE,
    FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE RESTRICT
);

-- ۱۲. جدول تاریخچه اصلاحات پرداخت حقوق (Payslip Payment Revisions)
CREATE TABLE IF NOT EXISTS payslip_payment_revisions (
    id TEXT PRIMARY KEY,
    payslip_id TEXT NOT NULL,
    edited_at TEXT NOT NULL,
    edited_by TEXT NOT NULL,
    reason TEXT NOT NULL,
    previous_paid_at_jalali TEXT NOT NULL,
    new_paid_at_jalali TEXT NOT NULL,
    previous_note TEXT,
    new_note TEXT,
    FOREIGN KEY (payslip_id) REFERENCES payslip_payments(payslip_id) ON DELETE CASCADE
);

-- ۱۳. جدول تنظیمات غیرمحرمانه سامانه پیامکی (SMS Settings - کلید API در مخزن امن سیستم‌عامل/سرور ذخیره می‌شود)
CREATE TABLE IF NOT EXISTS sms_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    enabled INTEGER NOT NULL DEFAULT 0,
    provider_id TEXT NOT NULL DEFAULT 'faraz_sms' CHECK (provider_id IN (
        'faraz_sms',
        'idehpardazan',
        'melipayamak',
        'ippanel',
        'modirpayamak',
        'tabannegar',
        'custom_rest',
        'other_provider'
    )),
    api_base_url TEXT NOT NULL DEFAULT 'https://edge.ippanel.com/v1',
    username TEXT,
    sender_number TEXT,
    provider_configs_json TEXT,
    template_text TEXT NOT NULL,
    auto_prompt_after_payment INTEGER NOT NULL DEFAULT 1,
    last_test_at TEXT,
    last_test_success INTEGER,
    last_test_message TEXT,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- ۱۴. جدول سابقه ارسال و وضعیت تحویل پیامک‌ها (SMS Dispatch Logs)
CREATE TABLE IF NOT EXISTS sms_dispatch_logs (
    id TEXT PRIMARY KEY,
    payslip_id TEXT,
    employee_id TEXT,
    employee_name TEXT NOT NULL,
    year INTEGER,
    month INTEGER,
    mobile TEXT NOT NULL,
    message TEXT NOT NULL,
    char_count INTEGER NOT NULL DEFAULT 0,
    segment_count INTEGER NOT NULL DEFAULT 1,
    provider_id TEXT NOT NULL DEFAULT 'faraz_sms',
    send_status TEXT NOT NULL DEFAULT 'sent' CHECK (send_status IN ('not_sent', 'sending', 'sent', 'failed')),
    status TEXT NOT NULL CHECK (status IN (
        'not_sent',
        'sending',
        'accepted_by_provider',
        'sent_to_operator',
        'sent_to_provider',
        'pending_delivery',
        'delivered',
        'delivery_failed',
        'failed',
        'delivery_unknown'
    )),
    delivery_status_label TEXT,
    provider_message_id TEXT,
    provider_result_message TEXT,
    error_message TEXT,
    delivery_status_text TEXT,
    delivery_checked_at TEXT,
    sent_at TEXT NOT NULL,
    is_test INTEGER DEFAULT 0,
    is_resend INTEGER DEFAULT 0,
    attempt_number INTEGER DEFAULT 1
);

