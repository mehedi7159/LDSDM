import React from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell,
} from 'recharts';

// Dashboard grade/pass charts, split out 13 Dec 2026 so recharts
// (~118 kB gzip) loads after the dashboard text, not before first paint.
const toBanglaDigits = (num: number | string | undefined | null, language: string) => {
  if (num === undefined || num === null || num === '') return '';
  const str = String(num);
  if (language !== 'bn') return str;
  const banglaNums: Record<string, string> = {
    '0': '০', '1': '১', '2': '২', '3': '৩', '4': '৪',
    '5': '৫', '6': '৬', '7': '৭', '8': '৮', '9': '৯', '.': '.',
  };
  return str.split('').map(char => banglaNums[char] || char).join('');
};

export const GradeTierChart: React.FC<{ gradeTiers: any[]; language: string }> = ({ gradeTiers, language }) => (
  <div className="h-64 w-full">
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={gradeTiers} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
        <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} interval={0} />
        <YAxis tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
        <Tooltip
          formatter={(val: any) => [`${toBanglaDigits(val, language)} জন`, 'শিক্ষার্থী']}
          contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px', fontWeight: 'bold' }}
        />
        <Bar dataKey="count" radius={[6, 6, 0, 0]}>
          {gradeTiers.map((entry, index) => (
            <Cell key={`cell-${index}`} fill={entry.fill} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  </div>
);

export const PassFailChart: React.FC<{ statusData: any[]; language: string }> = ({ statusData, language }) => (
  <div className="h-52 w-full flex items-center justify-center">
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie
          data={statusData}
          cx="50%"
          cy="50%"
          innerRadius={50}
          outerRadius={75}
          paddingAngle={4}
          dataKey="value"
        >
          {statusData.map((entry, index) => (
            <Cell key={`cell-${index}`} fill={entry.fill} />
          ))}
        </Pie>
        <Tooltip
          formatter={(val: any) => [`${toBanglaDigits(val, language)} জন`, '']}
          contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px', fontWeight: 'bold' }}
        />
      </PieChart>
    </ResponsiveContainer>
  </div>
);
