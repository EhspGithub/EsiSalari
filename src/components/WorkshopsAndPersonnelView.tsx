import React, { useState } from 'react';
import {
  Users,
  Building2,
  UserPlus,
  Search,
  ShieldAlert,
  CheckCircle2,
  Edit3,
  Power,
  Trash2,
  Plus,
} from 'lucide-react';
import { Employee, Workshop } from '../types/payroll';
import { formatToman, toPersianDigits } from '../utils/numberToPersianWords';

interface WorkshopsAndPersonnelViewProps {
  workshops: Workshop[];
  employees: Employee[];
  selectedWorkshopId: string;
  onSelectWorkshop: (id: string) => void;
  onAddWorkshop: (ws: Workshop) => void;
  onSaveEmployee: (emp: Employee) => void;
  onToggleEmployeeActive: (empId: string) => void;
  onDeleteEmployeeWithoutHistory: (empId: string) => void;
  onViewPayslipForEmployee: (empId: string) => void;
}

export const WorkshopsAndPersonnelView: React.FC<WorkshopsAndPersonnelViewProps> = ({
  workshops,
  employees,
  selectedWorkshopId,
  onSelectWorkshop,
  onAddWorkshop,
  onSaveEmployee,
  onToggleEmployeeActive,
  onDeleteEmployeeWithoutHistory,
  onViewPayslipForEmployee,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'personnel' | 'workshops'>('personnel');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [alertBanner, setAlertBanner] = useState<string | null>(null);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  // فرم کارگاه جدید
  const [wsName, setWsName] = useState('');
  const [wsEmployer, setWsEmployer] = useState('');
  const [wsNationalId, setWsNationalId] = useState('');
  const [wsSscCode, setWsSscCode] = useState('');
  const [wsEconomicCode, setWsEconomicCode] = useState('');
  const [wsPhone, setWsPhone] = useState('');
  const [wsAddress, setWsAddress] = useState('');

  const nextPersonnelCode = String(
    Math.max(123, ...employees.map((e) => Number(e.personnelCode) || 100)) + 1
  ).padStart(4, '0');

  const emptyEmployee: Employee = {
    id: `emp-${Date.now()}`,
    workshopId: selectedWorkshopId || workshops[0]?.id || 'ws-parsian-1',
    personnelCode: nextPersonnelCode,
    fullName: '',
    fatherName: '',
    nationalCode: '',
    idNumber: '',
    birthDate: '1373/05/12',
    maritalStatus: 'married',
    childrenCount: 1,
    mobile: '09120000000',
    address: 'تهران',
    educationDegree: 'کارشناسی',
    studyField: 'مهندسی کامپیوتر',
    jobTitle: 'کارشناس فنی',
    department: 'فناوری اطلاعات',
    hireDate: '1404/01/01',
    startDate: '1404/01/01',
    employmentType: 'contractual',
    contractType: 'full_time',
    insuranceNumber: '',
    bankCard: '',
    bankAccount: '',
    shebaNumber: 'IR',
    taxExemptionStatus: 'normal',
    insuranceStatus: 'insured',
    agreedBaseMonthly: 30000000,
    agreedSeniorityMonthly: 3000000,
    previousYearsExperience: 2,
    lastSeveranceBaseDate: '1404/01/01',
    hasPayrollHistory: false,
    isActive: true,
    description: '',
  };

  const [empForm, setEmpForm] = useState<Employee>(emptyEmployee);

  const openNewEmployeeForm = () => {
    setEditingEmployee(null);
    setEmpForm({ ...emptyEmployee, id: `emp-${Date.now()}`, personnelCode: nextPersonnelCode });
    setShowAddModal(true);
  };

  const openEditEmployeeForm = (emp: Employee) => {
    setEditingEmployee(emp);
    setEmpForm({ ...emp });
    setShowAddModal(true);
  };

  const handleEmployeeFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveEmployee(empForm);
    setShowAddModal(false);
    setAlertBanner(
      editingEmployee
        ? `اطلاعات پرسنلی «${empForm.fullName}» با موفقیت به‌روزرسانی شد.`
        : `کارمند جدید «${empForm.fullName}» با شناسه پرسنلی خودکار ${toPersianDigits(empForm.personnelCode)} ثبت شد.`
    );
    setTimeout(() => setAlertBanner(null), 5000);
  };

  const handleAttemptDelete = (emp: Employee) => {
    if (emp.hasPayrollHistory) {
      // قانون الزامی بخش دوم پرامپت: حذف فیزیکی کارکنانی که سابقه حقوقی دارند ممنوع است
      if (emp.isActive) {
        onToggleEmployeeActive(emp.id);
      }
      setAlertBanner(
        `منع قانونی حذف فیزیکی: کارمند «${emp.fullName}» دارای سابقه حقوقی و بیمه‌ای است. طبق ضوابط حسابرسی، حذف فیزیکی مجاز نیست و وضعیت وی به «غیرفعال» تغییر یافت.`
      );
      setTimeout(() => setAlertBanner(null), 6000);
    } else {
      onDeleteEmployeeWithoutHistory(emp.id);
      setAlertBanner(`کارمند «${emp.fullName}» (فاقد سابقه فیش حقوقی) حذف شد.`);
      setTimeout(() => setAlertBanner(null), 4000);
    }
  };

  const handleCreateWorkshop = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsName.trim()) return;
    const newWs: Workshop = {
      id: `ws-${Date.now()}`,
      name: wsName,
      departmentSubtitle: 'مدیریت منابع انسانی و امور کارکنان',
      employerName: wsEmployer || 'کارفرما',
      nationalId: wsNationalId || '10100000000',
      socialSecurityCode: wsSscCode || '0011223344',
      economicCode: wsEconomicCode || '411000000000',
      phone: wsPhone,
      address: wsAddress,
      description: 'کارگاه ثبت‌شده در سامانه',
      isActive: true,
    };
    onAddWorkshop(newWs);
    setWsName('');
    setWsEmployer('');
    setWsNationalId('');
    setWsSscCode('');
    setAlertBanner(`کارگاه جدید «${newWs.name}» با کد کارگاهی ${toPersianDigits(newWs.socialSecurityCode)} ثبت شد.`);
    setTimeout(() => setAlertBanner(null), 5000);
  };

  const filteredEmployees = employees.filter((e) => {
    const matchesSearch =
      e.fullName.includes(searchQuery) ||
      e.nationalCode.includes(searchQuery) ||
      e.personnelCode.includes(searchQuery) ||
      e.jobTitle.includes(searchQuery) ||
      e.department.includes(searchQuery);
    const matchesStatus =
      statusFilter === 'all' ? true : statusFilter === 'active' ? e.isActive : !e.isActive;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      {/* نوار تغییر تب پرسنل / کارگاه‌ها */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
          <button
            onClick={() => setActiveSubTab('personnel')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeSubTab === 'personnel'
                ? 'bg-[#163B6D] text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>پرونده پرسنل و قراردادها ({toPersianDigits(employees.length)} نفر)</span>
          </button>
          <button
            onClick={() => setActiveSubTab('workshops')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeSubTab === 'workshops'
                ? 'bg-[#163B6D] text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>مدیریت کارگاه‌ها و شرکت‌ها ({toPersianDigits(workshops.length)} کارگاه)</span>
          </button>
        </div>

        {activeSubTab === 'personnel' && (
          <button
            onClick={openNewEmployeeForm}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>ثبت کارمند جدید</span>
          </button>
        )}
      </div>

      {alertBanner && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-bold flex items-center gap-2.5">
          <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
          <span>{alertBanner}</span>
        </div>
      )}

      {activeSubTab === 'personnel' ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          {/* فیلتر و جستجو */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجوی نام، کد ملی، شماره پرسنلی، سمت یا واحد..."
                className="w-full pr-10 pl-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs">
              {[
                { id: 'all', label: 'همه پرسنل' },
                { id: 'active', label: 'فعال' },
                { id: 'inactive', label: 'غیرفعال (دارای سابقه)' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setStatusFilter(tab.id as any)}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* جدول پرسنل در دسکتاپ */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-3 px-3 text-right">کد پرسنلی</th>
                  <th className="py-3 px-3 text-right">نام و نام خانوادگی</th>
                  <th className="py-3 px-3 text-center">کد ملی / شماره بیمه</th>
                  <th className="py-3 px-3 text-right">سمت و واحد سازمانی</th>
                  <th className="py-3 px-3 text-center">تأهل / فرزندان</th>
                  <th className="py-3 px-3 text-center">حقوق پایه (تومان)</th>
                  <th className="py-3 px-3 text-center">پایه سنوات</th>
                  <th className="py-3 px-3 text-center">وضعیت</th>
                  <th className="py-3 px-3 text-center">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredEmployees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-3 font-bold tabular-nums text-blue-700 dark:text-blue-400">
                      {toPersianDigits(emp.personnelCode)}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-bold text-slate-900 dark:text-white">{emp.fullName}</div>
                      <div className="text-[11px] text-slate-500">
                        نام پدر: {emp.fatherName} · استخدام: {toPersianDigits(emp.hireDate)}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center tabular-nums">
                      <div className="font-semibold">{toPersianDigits(emp.nationalCode)}</div>
                      <div className="text-[11px] text-slate-500">
                        بیمه: {toPersianDigits(emp.insuranceNumber || '—')}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">{emp.jobTitle}</div>
                      <div className="text-[11px] text-slate-500">{emp.department}</div>
                    </td>
                    <td className="py-3 px-3 text-center">
                      {emp.maritalStatus === 'married' ? 'متأهل' : 'مجرد'} ·{' '}
                      {toPersianDigits(emp.childrenCount)} فرزند
                    </td>
                    <td className="py-3 px-3 text-center font-bold tabular-nums text-slate-900 dark:text-white">
                      {formatToman(emp.agreedBaseMonthly)}
                    </td>
                    <td className="py-3 px-3 text-center font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                      {formatToman(emp.agreedSeniorityMonthly)}
                    </td>
                    <td className="py-3 px-3 text-center">
                      {emp.isActive ? (
                        <span className="text-emerald-700 dark:text-emerald-400 font-bold">فعال</span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400 font-bold">غیرفعال</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => onViewPayslipForEmployee(emp.id)}
                          className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 hover:bg-blue-100 font-bold text-[11px] cursor-pointer"
                        >
                          فیش حقوقی
                        </button>
                        <button
                          onClick={() => openEditEmployeeForm(emp)}
                          title="ویرایش پرونده"
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => onToggleEmployeeActive(emp.id)}
                          title={emp.isActive ? 'غیرفعال‌سازی کارمند' : 'فعال‌سازی مجدد'}
                          className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 cursor-pointer"
                        >
                          <Power className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleAttemptDelete(emp)}
                          title="حذف (برای پرسنل دارای سابقه حقوقی به غیرفعال‌سازی تبدیل می‌شود)"
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* مدیریت کارگاه‌ها */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            {workshops.map((ws) => (
              <div
                key={ws.id}
                onClick={() => onSelectWorkshop(ws.id)}
                className={`p-5 rounded-2xl border transition-all cursor-pointer ${
                  selectedWorkshopId === ws.id
                    ? 'bg-blue-50/40 dark:bg-blue-950/20 border-blue-600'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                      {ws.name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">{ws.departmentSubtitle}</p>
                  </div>
                  {selectedWorkshopId === ws.id && (
                    <span className="text-xs font-bold text-blue-700 dark:text-blue-400">
                      کارگاه فعال انتخاب‌شده
                    </span>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs text-slate-700 dark:text-slate-300">
                  <div>
                    <span className="text-slate-500">کارفرما:</span>{' '}
                    <strong className="font-bold">{ws.employerName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">کد کارگاهی بیمه:</span>{' '}
                    <strong className="font-bold tabular-nums">{toPersianDigits(ws.socialSecurityCode)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">شناسه ملی:</span>{' '}
                    <strong className="font-bold tabular-nums">{toPersianDigits(ws.nationalId)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">کد اقتصادی:</span>{' '}
                    <strong className="font-bold tabular-nums">{toPersianDigits(ws.economicCode)}</strong>
                  </div>
                  <div className="col-span-2">
                    <span className="text-slate-500">آدرس:</span> {ws.address}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={handleCreateWorkshop}
            className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-600" />
              <span>تعریف کارگاه یا شرکت جدید</span>
            </h3>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                نام شرکت یا کارگاه
              </label>
              <input
                type="text"
                value={wsName}
                onChange={(e) => setWsName(e.target.value)}
                placeholder="مثلاً: کلینیک تخصصی سلامت پارسیان"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  نام و نام خانوادگی کارفرما
                </label>
                <input
                  type="text"
                  value={wsEmployer}
                  onChange={(e) => setWsEmployer(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  کد کارگاهی تأمین اجتماعی
                </label>
                <input
                  type="text"
                  value={wsSscCode}
                  onChange={(e) => setWsSscCode(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  شناسه ملی / کد ملی
                </label>
                <input
                  type="text"
                  value={wsNationalId}
                  onChange={(e) => setWsNationalId(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  کد اقتصادی
                </label>
                <input
                  type="text"
                  value={wsEconomicCode}
                  onChange={(e) => setWsEconomicCode(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                آدرس کارگاه
              </label>
              <input
                type="text"
                value={wsAddress}
                onChange={(e) => setWsAddress(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold cursor-pointer"
            >
              ثبت کارگاه جدید
            </button>
          </form>
        </div>
      )}

      {/* مودال ثبت / ویرایش کامل اطلاعات پرسنل */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-3xl w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                {editingEmployee
                  ? `ویرایش پرونده پرسنلی: ${editingEmployee.fullName}`
                  : `ثبت کارمند جدید (کد پرسنلی خودکار: ${toPersianDigits(empForm.personnelCode)})`}
              </h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                بستن ✕
              </button>
            </div>

            <form onSubmit={handleEmployeeFormSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-bold mb-1">نام و نام خانوادگی *</label>
                  <input
                    type="text"
                    value={empForm.fullName}
                    onChange={(e) => setEmpForm({ ...empForm, fullName: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">نام پدر *</label>
                  <input
                    type="text"
                    value={empForm.fatherName}
                    onChange={(e) => setEmpForm({ ...empForm, fatherName: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">کد ملی *</label>
                  <input
                    type="text"
                    value={empForm.nationalCode}
                    onChange={(e) => setEmpForm({ ...empForm, nationalCode: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">سمت شغلی *</label>
                  <input
                    type="text"
                    value={empForm.jobTitle}
                    onChange={(e) => setEmpForm({ ...empForm, jobTitle: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">واحد سازمانی *</label>
                  <input
                    type="text"
                    value={empForm.department}
                    onChange={(e) => setEmpForm({ ...empForm, department: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">شماره بیمه تأمین اجتماعی</label>
                  <input
                    type="text"
                    value={empForm.insuranceNumber}
                    onChange={(e) => setEmpForm({ ...empForm, insuranceNumber: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">وضعیت تأهل</label>
                  <select
                    value={empForm.maritalStatus}
                    onChange={(e) =>
                      setEmpForm({ ...empForm, maritalStatus: e.target.value as any })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  >
                    <option value="married">متأهل</option>
                    <option value="single">مجرد</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">تعداد فرزندان</label>
                  <input
                    type="number"
                    min={0}
                    value={empForm.childrenCount}
                    onChange={(e) =>
                      setEmpForm({ ...empForm, childrenCount: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">نوع استخدام</label>
                  <select
                    value={empForm.employmentType}
                    onChange={(e) =>
                      setEmpForm({ ...empForm, employmentType: e.target.value as any })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  >
                    <option value="contractual">قراردادی</option>
                    <option value="official">رسمی</option>
                    <option value="project">پیمانی</option>
                    <option value="hourly">ساعتی</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">حقوق پایه ماهانه (تومان)</label>
                  <input
                    type="number"
                    value={empForm.agreedBaseMonthly}
                    onChange={(e) =>
                      setEmpForm({ ...empForm, agreedBaseMonthly: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">پایه سنوات ماهانه (تومان)</label>
                  <input
                    type="number"
                    value={empForm.agreedSeniorityMonthly}
                    onChange={(e) =>
                      setEmpForm({ ...empForm, agreedSeniorityMonthly: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">تاریخ استخدام (شمسی)</label>
                  <input
                    type="text"
                    value={empForm.hireDate}
                    onChange={(e) =>
                      setEmpForm({ ...empForm, hireDate: e.target.value, startDate: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">شماره شبا (IBAN)</label>
                  <input
                    type="text"
                    value={empForm.shebaNumber}
                    onChange={(e) => setEmpForm({ ...empForm, shebaNumber: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">شماره کارت بانکی</label>
                  <input
                    type="text"
                    value={empForm.bankCard}
                    onChange={(e) => setEmpForm({ ...empForm, bankCard: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">وضعیت معافیت مالیاتی</label>
                  <select
                    value={empForm.taxExemptionStatus}
                    onChange={(e) =>
                      setEmpForm({ ...empForm, taxExemptionStatus: e.target.value as any })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  >
                    <option value="normal">عادی (پلکانی با سقف معافیت)</option>
                    <option value="free_zone">معاف مناطق آزاد / ویژه</option>
                    <option value="veteran_exempt">معاف ایثارگری (ماده ۵۶)</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold cursor-pointer"
                >
                  ذخیره پرونده پرسنلی
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
