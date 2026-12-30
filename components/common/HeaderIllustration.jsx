// Decorative line art for ERP page headers.
function WheatStems() {
  return (
    <g>
      {[0, 1, 2].map((stem) => (
        <g key={stem} transform={`translate(${65 + stem * 47} 122) rotate(${-28 + stem * 17})`}>
          <path d="M0 0 Q-8 -48 0 -100" />
          {[0, 1, 2, 3].map((leaf) => (
            <g key={leaf} transform={`translate(${-3 + leaf * 0.7} ${-43 - leaf * 12})`}>
              <path d="M0 0 Q-15 -2 -15 -14 Q-2 -12 0 0Z M0 -4 Q12 -6 13 -18 Q2 -15 0 -4Z" />
            </g>
          ))}
          <path d="M0 -91 Q-6 -100 0 -108 Q6 -100 0 -91Z" />
        </g>
      ))}
    </g>
  );
}

const illustrations = {
  chart: (
    <g>
      <path d="M29 98 H191 M41 92 V69 H62 V92 M79 92 V54 H100 V92 M117 92 V38 H138 V92 M155 92 V22 H176 V92" />
      <path d="M33 54 L82 35 L111 40 L175 12 M159 12 H175 V28" />
    </g>
  ),
  coins: (
    <g>
      <ellipse cx="72" cy="47" rx="38" ry="12" />
      <path d="M34 47 V85 C34 101 110 101 110 85 V47 M34 60 C34 76 110 76 110 60 M34 73 C34 89 110 89 110 73" />
      <ellipse cx="150" cy="75" rx="35" ry="11" />
      <path d="M115 75 V96 C115 111 185 111 185 96 V75 M115 86 C115 101 185 101 185 86" />
    </g>
  ),
  receipt: (
    <g>
      <path d="M55 17 H143 V103 L132 96 L121 103 L110 96 L99 103 L88 96 L77 103 L66 96 L55 103Z" />
      <path d="M70 33 H127 M70 45 H127 M70 57 H104 M70 73 H127 M70 84 H96" />
    </g>
  ),
  ledger: (
    <g>
      <path d="M29 32 Q55 22 86 35 Q114 22 143 32 V94 Q115 85 86 99 Q56 85 29 94Z M86 35 V99" />
      <path d="M39 45 Q57 40 75 47 M39 56 Q57 51 75 58 M39 67 Q57 62 75 69 M98 46 Q116 39 133 44 M98 58 Q116 51 133 56" />
      <ellipse cx="164" cy="86" rx="23" ry="8" />
      <path d="M141 86 V99 C141 110 187 110 187 99 V86 M141 93 C141 104 187 104 187 93" />
      <ellipse cx="164" cy="72" rx="20" ry="7" />
      <path d="M144 72 V80 C144 90 184 90 184 80 V72" />
    </g>
  ),
  warehouse: (
    <g>
      <path d="M24 51 L91 19 L163 51 M34 48 V99 H153 V48 M45 53 H141 M62 99 V61 H124 V99 M62 72 H124 M62 83 H124" />
      <path d="M164 99 Q170 66 190 42 M173 72 Q159 67 161 56 Q173 58 177 69 M180 59 Q193 56 195 45 Q184 45 180 59 M185 50 Q181 39 188 32 Q195 39 185 50" />
      <path d="M20 100 H196" />
    </g>
  ),
  people: (
    <g>
      <circle cx="79" cy="43" r="16" />
      <path d="M45 94 V85 Q46 64 79 64 Q110 64 113 85 V94Z M53 94 V86 M104 94 V86" />
      <path d="M112 33 Q130 30 135 45 Q138 58 125 64 M123 68 Q151 70 155 92 H124" />
      <path d="M43 43 Q28 43 26 56 Q25 65 34 71 M34 74 Q18 77 16 93 H34" />
    </g>
  ),
  vehicle: (
    <g>
      <path d="M24 75 V40 H112 V75 M112 52 H139 L159 70 V85 H146 M25 85 H41 M63 85 H122 M112 75 H159 M120 57 H137 L148 69 H120Z" />
      <circle cx="52" cy="85" r="11" /><circle cx="134" cy="85" r="11" />
      <circle cx="52" cy="85" r="4" /><circle cx="134" cy="85" r="4" />
      <path d="M34 51 H99 M34 60 H99 M18 99 H169" />
    </g>
  ),
  bank: (
    <g>
      <path d="M24 42 L89 17 L155 42Z M30 48 H148 M34 93 H145 M26 100 H154 M43 49 V91 M55 49 V91 M78 49 V91 M90 49 V91 M113 49 V91 M125 49 V91" />
      <circle cx="89" cy="32" r="5" />
      <ellipse cx="172" cy="88" rx="20" ry="7" />
      <path d="M152 88 V99 C152 109 192 109 192 99 V88 M152 94 C152 104 192 104 192 94" />
    </g>
  ),
};

export function CardIllustration({ kind = 'wheat' }) {
  return (
    <svg viewBox="10 8 195 108" fill="none" aria-hidden="true" data-kind={kind} className="card-illustration">
      <g stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        {illustrations[kind] || <WheatStems />}
      </g>
    </svg>
  );
}

export default function HeaderIllustration({ kind = 'wheat', light = false }) {
  return (
    <svg viewBox="0 0 240 120" fill="none" aria-hidden="true" className={`header-illustration ${light ? 'header-illustration-light' : ''}`}>
      <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        {illustrations[kind] || <WheatStems />}
      </g>
    </svg>
  );
}
