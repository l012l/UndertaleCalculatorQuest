import React from 'react';

export const CreditsBadge: React.FC = () => {
  return (
    <footer
      aria-label="Créditos del proyecto"
      className="fixed bottom-3 right-4 z-50 pointer-events-auto select-none"
    >
      <div className="group inline-flex items-center gap-2 px-2.5 py-1 border border-[#242429] bg-[#08080a]/90 text-[10px] font-display tracking-widest text-[#7c7c84] transition-colors duration-200 hover:border-[#f4f4f2] hover:text-[#f4f4f2]">
        <span
          className="inline-block w-1.5 h-1.5 bg-[#5a5a62] transition-colors duration-200 group-hover:bg-[#f4f4f2]"
          aria-hidden="true"
        />
        <span>CREATED BY DAVID_XRS</span>
      </div>
    </footer>
  );
};
