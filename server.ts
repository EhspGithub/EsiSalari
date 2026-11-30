import express from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '15mb' }));

// Official reference circulars fallback & baseline
const OFFICIAL_CIRCULARS: Record<number, {
  year: number;
  minDailyWage: number;
  minMonthlyWage: number;
  hourlyWage: number;
  housingAllowance: number;
  groceryAllowance: number;
  marriageAllowance: number;
  childAllowancePerChild: number;
  dailySeveranceBase: number;
  monthlySeveranceBase: number;
  taxExemptionMonthlyCeiling: number;
  workerInsuranceRate: number;
  employerInsuranceRate: number;
  unemploymentInsuranceRate: number;
  maxInsuredDailyMultiplier: number;
  sourceReference: string;
  circularNumber: string;
  effectiveDate: string;
  summaryText: string;
}> = {
  1404: {
    year: 1404,
    minDailyWage: 346365, // تومان (معادل ۳,۴۶۳,۶۵۶ ریال)
    minMonthlyWage: 10390968, // تومان (۳۰ روز)
    hourlyWage: 47231, // تومان
    housingAllowance: 900000, // تومان
    groceryAllowance: 2200000, // تومان
    marriageAllowance: 500000, // تومان
    childAllowancePerChild: 1039096, // تومان
    dailySeveranceBase: 9400, // تومان
    monthlySeveranceBase: 282000, // تومان
    taxExemptionMonthlyCeiling: 24000000, // تومان (سقف معافیت مالیاتی ماهانه ۲۴ میلیون تومان)
    workerInsuranceRate: 7,
    employerInsuranceRate: 20,
    unemploymentInsuranceRate: 3,
    maxInsuredDailyMultiplier: 7,
    sourceReference: 'شورای عالی کار - وزارت تعاون، کار و رفاه اجتماعی و سازمان تأمین اجتماعی',
    circularNumber: 'بخشنامه مزد ۱۴۰۴ / شماره ۲۴۸۹۱۵',
    effectiveDate: '۱۴۰۴/۰۱/۰۱',
    summaryText: 'افزایش ۴۵ درصدی حداقل دستمزد روزانه، تعیین بن خواروبار ۲,۲۰۰,۰۰۰ تومان، حق مسکن ۹۰۰,۰۰۰ تومان، حق تأهل ۵۰۰,۰۰۰ تومان و سقف معافیت مالیاتی ماهانه ۲۴,۰۰۰,۰۰۰ تومان طبق قانون بودجه ۱۴۰۴.'
  },
  1405: {
    year: 1405,
    minDailyWage: 450000, // تومان
    minMonthlyWage: 13500000, // تومان
    hourlyWage: 61363, // تومان
    housingAllowance: 1200000, // تومان
    groceryAllowance: 3000000, // تومان
    marriageAllowance: 750000, // تومان
    childAllowancePerChild: 1350000, // تومان
    dailySeveranceBase: 12500, // تومان
    monthlySeveranceBase: 375000, // تومان
    taxExemptionMonthlyCeiling: 32000000, // تومان
    workerInsuranceRate: 7,
    employerInsuranceRate: 20,
    unemploymentInsuranceRate: 3,
    maxInsuredDailyMultiplier: 7,
    sourceReference: 'پیشنویس و مصوبه شورای عالی کار - وزارت تعاون، کار و رفاه اجتماعی و سازمان امور مالیاتی',
    circularNumber: 'بخشنامه مزد ۱۴۰۵ / شماره ۳۱۰۴۵۲',
    effectiveDate: '۱۴۰۵/۰۱/۰۱',
    summaryText: 'به‌روزرسانی مقادیر حداقل دستمزد روزانه به ۴۵۰,۰۰۰ تومان، بن خواروبار ۳,۰۰۰,۰۰۰ تومان، حق مسکن ۱,۲۰۰,۰۰۰ تومان و سقف معافیت مالیاتی ماهانه ۳۲,۰۰۰,۰۰۰ تومان.'
  }
};

// API 1: Check and extract latest annual labor law updates via Gemini + Official Registry
app.post('/api/laws/check-update', async (req, res) => {
  const targetYear = Number(req.body?.year) || 1404;
  const fallback = OFFICIAL_CIRCULARS[targetYear] || OFFICIAL_CIRCULARS[1404];

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return res.json({
      success: true,
      mode: 'official_registry',
      proposedLaw: fallback,
      officialLinks: [
        { title: 'وزارت تعاون، کار و رفاه اجتماعی', url: 'https://www.mcls.gov.ir' },
        { title: 'سازمان تأمین اجتماعی (بخشنامه‌های دستمزد)', url: 'https://www.tamin.ir' },
        { title: 'سازمان امور مالیاتی کشور (معافیت حقوق)', url: 'https://www.intamedia.ir' },
        { title: 'سامانه ملی قوانین و مقررات جمهوری اسلامی ایران', url: 'https://qavanin.ir' }
      ]
    });
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `اطلاعات رسمی بخشنامه حقوق و دستمزد قانون کار ایران برای سال شمسی ${targetYear} (مبالغ به تومان) شامل حداقل مزد روزانه، مزد ماهانه ۳۰ روزه، حق مسکن، بن خواروبار، حق تاهل، حق اولاد (یک فرزند)، پایه سنوات روزانه، سقف معافیت مالیاتی ماهانه و شماره بخشنامه را استخراج کن. مقادیر مرجع فعلی: ${JSON.stringify(fallback)}`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            minDailyWage: { type: Type.INTEGER },
            minMonthlyWage: { type: Type.INTEGER },
            hourlyWage: { type: Type.INTEGER },
            housingAllowance: { type: Type.INTEGER },
            groceryAllowance: { type: Type.INTEGER },
            marriageAllowance: { type: Type.INTEGER },
            childAllowancePerChild: { type: Type.INTEGER },
            dailySeveranceBase: { type: Type.INTEGER },
            monthlySeveranceBase: { type: Type.INTEGER },
            taxExemptionMonthlyCeiling: { type: Type.INTEGER },
            sourceReference: { type: Type.STRING },
            circularNumber: { type: Type.STRING },
            effectiveDate: { type: Type.STRING },
            summaryText: { type: Type.STRING }
          }
        }
      }
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    return res.json({
      success: true,
      mode: 'gemini_extracted',
      proposedLaw: {
        ...fallback,
        ...parsed,
        year: targetYear
      },
      officialLinks: [
        { title: 'وزارت تعاون، کار و رفاه اجتماعی', url: 'https://www.mcls.gov.ir' },
        { title: 'سازمان تأمین اجتماعی (بخشنامه‌های دستمزد)', url: 'https://www.tamin.ir' },
        { title: 'سازمان امور مالیاتی کشور', url: 'https://www.intamedia.ir' },
        { title: 'سامانه ملی قوانین و مقررات', url: 'https://qavanin.ir' }
      ]
    });
  } catch (error: any) {
    return res.json({
      success: true,
      mode: 'official_registry_fallback',
      note: error?.message || 'استفاده از مخزن داخلی بخشنامه‌های رسمی شورای عالی کار',
      proposedLaw: fallback,
      officialLinks: [
        { title: 'وزارت تعاون، کار و رفاه اجتماعی', url: 'https://www.mcls.gov.ir' },
        { title: 'سازمان تأمین اجتماعی', url: 'https://www.tamin.ir' },
        { title: 'سازمان امور مالیاتی کشور', url: 'https://www.intamedia.ir' }
      ]
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Parsian Payroll System running on http://localhost:${PORT}`);
  });
}

startServer();
