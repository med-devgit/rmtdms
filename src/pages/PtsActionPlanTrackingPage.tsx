import React, { useState } from 'react';

const rows = [
  {
    year: '2024',
    semester: '1st Semester',
    track: 'Track 1',
    submittedActionPlan: '12',
    accomplishedApsr: '10',
    submittedMovs: '9',
    rateSubmission: '75%',
    completed: '6',
    ongoing: '3',
    notYetStarted: '1',
    notApplicable: '2',
    total: '12',
    furtherVerification: '4',
  },
  {
    year: '2024',
    semester: '2nd Semester',
    track: 'Track 2',
    submittedActionPlan: '14',
    accomplishedApsr: '12',
    submittedMovs: '11',
    rateSubmission: '86%',
    completed: '7',
    ongoing: '4',
    notYetStarted: '1',
    notApplicable: '2',
    total: '14',
    furtherVerification: '3',
  },
];

const statusTabs = [
  'Data',
  'Re-echo Session',
  'RIA institutionalization',
  'PIS / RIS Implementation',
  'Others RIA Initiatives',
];

export const PtsActionPlanTrackingPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<string>('Data');

  return (
    <div className="space-y-6">
      <header className="border-b border-[#E6E4DF] pb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#85827A]">
            PTS Workspace
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-[-0.02em] text-[#161614] sm:text-[28px]">
            Action Plan Tracking
          </h1>
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-md border border-[#C9E2DC] bg-[#EEF5F3] px-2.5 py-1 text-[11px] font-medium text-[#0F6E66]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#0F6E66]" />
          Monitoring Status
        </div>
      </header>

      <div className="paper-sheet p-2.5">
        <div className="flex flex-wrap gap-1.5">
          {statusTabs.map((tab) => {
            const isActive = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#161614] text-white'
                    : 'text-[#57554F] hover:bg-[#F4F3EF] hover:text-[#161614]'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>
      </div>

      {activeTab === 'Data' ? (
        <div className="rounded-lg border border-dashed border-[#D2CFC8] bg-white p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#161614]">Upload Excel Results</h2>
              <p className="mt-0.5 text-xs text-[#57554F]">Upload the results file for the selected PTS data set.</p>
            </div>
            <label className="inline-flex cursor-pointer items-center justify-center rounded-md border border-[#E6E4DF] bg-[#FAF9F6] px-4 py-2 text-xs font-medium text-[#161614] hover:border-[#CFCBC3] hover:bg-[#F4F3EF] transition-colors">
              <input type="file" accept=".xlsx,.xls,.csv" className="hidden" />
              Upload Excel File
            </label>
          </div>
        </div>
      ) : (
        <div className="paper-sheet overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full border-collapse">
              <thead className="bg-[#F4F3EF] text-left">
                <tr className="border-b border-[#E6E4DF]">
                  <th colSpan={3} className="border-r border-[#E6E4DF] px-3 py-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#57554F]">
                    Coverage
                  </th>
                  <th colSpan={3} className="border-r border-[#E6E4DF] px-3 py-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#57554F]">
                    No. of Agencies
                  </th>
                  <th className="border-r border-[#E6E4DF] px-3 py-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#57554F]">
                    Rate Submission (%)
                  </th>
                  <th colSpan={5} className="border-r border-[#E6E4DF] px-3 py-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#57554F]">
                    Status Action Plan
                  </th>
                  <th className="px-3 py-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#57554F]">
                    No. of Submission for further verification
                  </th>
                </tr>
                <tr className="border-b border-[#E6E4DF] bg-[#FAF9F6]">
                  <th className="border-r border-[#E6E4DF] px-3 py-2 text-[11px] font-semibold text-[#57554F]">
                    Year
                  </th>
                  <th className="border-r border-neutral-200 px-3 py-2 text-[11px] font-semibold text-neutral-700">
                    Semester
                  </th>
                  <th className="border-r border-neutral-200 px-3 py-2 text-[11px] font-semibold text-neutral-700">
                    Track
                  </th>

                  <th className="border-r border-neutral-200 px-3 py-2 text-[11px] font-semibold text-neutral-700">
                    Submitted Action Plan
                  </th>
                  <th className="border-r border-neutral-200 px-3 py-2 text-[11px] font-semibold text-neutral-700">
                    Accomplished APSR Survey Form
                  </th>
                  <th className="border-r border-neutral-200 px-3 py-2 text-[11px] font-semibold text-neutral-700">
                    Submitted MOVs
                  </th>

                  <th className="border-r border-neutral-200 px-3 py-2 text-[11px] font-semibold text-neutral-700">
                    Rate Submission (%)
                  </th>

                  <th className="border-r border-neutral-200 px-3 py-2 text-[11px] font-semibold text-neutral-700">
                    Completed
                  </th>
                  <th className="border-r border-neutral-200 px-3 py-2 text-[11px] font-semibold text-neutral-700">
                    On-going
                  </th>
                  <th className="border-r border-neutral-200 px-3 py-2 text-[11px] font-semibold text-neutral-700">
                    Not Yet Started
                  </th>
                  <th className="border-r border-neutral-200 px-3 py-2 text-[11px] font-semibold text-neutral-700">
                    Not Applicable
                  </th>
                  <th className="border-r border-neutral-200 px-3 py-2 text-[11px] font-semibold text-neutral-700">
                    Total
                  </th>

                  <th className="px-3 py-2 text-[11px] font-semibold text-neutral-700">
                    No. of Submission for further verification
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 bg-white text-sm text-neutral-700">
                {rows.map((row) => (
                  <tr key={`${row.year}-${row.semester}-${row.track}`} className="hover:bg-neutral-50">
                    <td className="border-r border-neutral-200 px-3 py-3 text-[12px] font-medium text-neutral-800">
                      {row.year}
                    </td>
                    <td className="border-r border-neutral-200 px-3 py-3 text-[12px] text-neutral-700">
                      {row.semester}
                    </td>
                    <td className="border-r border-neutral-200 px-3 py-3 text-[12px] text-neutral-700">
                      {row.track}
                    </td>

                    <td className="border-r border-neutral-200 px-3 py-3 text-center text-[12px] text-neutral-700">
                      {row.submittedActionPlan}
                    </td>
                    <td className="border-r border-neutral-200 px-3 py-3 text-center text-[12px] text-neutral-700">
                      {row.accomplishedApsr}
                    </td>
                    <td className="border-r border-neutral-200 px-3 py-3 text-center text-[12px] text-neutral-700">
                      {row.submittedMovs}
                    </td>

                    <td className="border-r border-neutral-200 px-3 py-3 text-center text-[12px] font-semibold text-neutral-800">
                      {row.rateSubmission}
                    </td>

                    <td className="border-r border-neutral-200 px-3 py-3 text-center text-[12px] text-neutral-700">
                      {row.completed}
                    </td>
                    <td className="border-r border-neutral-200 px-3 py-3 text-center text-[12px] text-neutral-700">
                      {row.ongoing}
                    </td>
                    <td className="border-r border-neutral-200 px-3 py-3 text-center text-[12px] text-neutral-700">
                      {row.notYetStarted}
                    </td>
                    <td className="border-r border-neutral-200 px-3 py-3 text-center text-[12px] text-neutral-700">
                      {row.notApplicable}
                    </td>
                    <td className="border-r border-neutral-200 px-3 py-3 text-center text-[12px] font-semibold text-neutral-800">
                      {row.total}
                    </td>

                    <td className="px-3 py-3 text-center text-[12px] font-medium text-neutral-800">
                      {row.furtherVerification}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
