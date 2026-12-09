import React from 'react';

export interface BlankPageProps {
  title: string;
}

export const BlankPage: React.FC<BlankPageProps> = ({ title }) => {
  return (
    <div className="min-h-[360px] flex items-center justify-center rounded-lg border border-dashed border-[#D2CFC8] bg-white">
      <div className="text-center px-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#85827A]">
          Workspace
        </p>
        <h1 className="mt-1.5 text-xl font-semibold tracking-[-0.02em] text-[#161614]">{title}</h1>
        <p className="mt-1 text-xs text-[#57554F]">This workspace is ready for configuration.</p>
      </div>
    </div>
  );
};
