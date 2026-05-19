import React, { useEffect, useRef, useState } from 'react';
import mermaid from 'mermaid';
import { AlertTriangle } from 'lucide-react';

mermaid.initialize({
  startOnLoad: false,
  theme: 'base',
  themeVariables: {
    fontFamily: 'JetBrains Mono',
    fontSize: '11px',
    primaryColor: '#111111',
    primaryTextColor: '#FFFFFF',
    primaryBorderColor: '#111111',
    lineColor: '#111111',
    secondaryColor: '#3b82f6',
    tertiaryColor: '#FFFFFF',
    mainBkg: '#FFFFFF',
    nodeBorder: '#111111',
  },
  flowchart: {
    curve: 'basis',
    htmlLabels: true,
    useMaxWidth: false,
    padding: 20
  },
});

interface ThoughtTreeProps {
  chart: string;
  onNodeClick?: (index: number) => void;
}

const ThoughtTree: React.FC<ThoughtTreeProps> = ({ chart, onNodeClick }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (ref.current && chart) {
      setError(null);
      ref.current.removeAttribute('data-processed');
      const id = 'mermaid-' + Math.random().toString(36).substring(2, 11).replace(/^[0-9]/, 'a');
      
      mermaid.render(id, chart)
        .then(({ svg }) => {
          if (ref.current) {
            ref.current.innerHTML = svg;
            ref.current.classList.add('opacity-100');

            // SVG styling to prevent shrinking
            const svgElement = ref.current.querySelector('svg');
            if (svgElement) {
              svgElement.style.maxWidth = '100%';
              svgElement.style.height = 'auto';
              svgElement.style.maxHeight = '800px';
              
              if (onNodeClick) {
                const nodes = svgElement.querySelectorAll('.node');
                nodes.forEach((node) => {
                  node.classList.add('cursor-pointer', 'hover:opacity-80', 'transition-all');
                  (node as HTMLElement).style.cursor = 'pointer';
                  node.addEventListener('click', (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  
                  // 探索ロジック
                  let current: Element | null = node;
                  let index = NaN;
                  
                  while (current && current !== svgElement) {
                    const nodeId = current.id || '';
                    const match = nodeId.match(/Node(\d+)/);
                    if (match) {
                      index = parseInt(match[1], 10);
                      break;
                    }
                    current = current.parentElement;
                  }

                  if (!isNaN(index)) {
                     onNodeClick(index);
                  }
                });
              });
            }
            }
          }
        })
        .catch((e) => {
          console.error('Mermaid render error:', e);
          setError('Failed to render logic tree. Syntax may be invalid.');
        });
    }
  }, [chart, onNodeClick]);

  if (error) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-surface border border-red-500/10 p-12 overflow-auto">
        <AlertTriangle className="text-red-500 mb-4" size={32} strokeWidth={1.5} />
        <span className="font-mono text-[10px] text-red-500 font-bold uppercase tracking-widest mb-6">{error}</span>
        
        <div className="w-full max-w-md bg-ink/5 p-6 rounded-xl border border-ink/10">
          <p className="font-mono text-[8px] opacity-40 uppercase mb-3 font-black">Raw_Stream_Dump</p>
          <pre className="font-mono text-[9px] whitespace-pre-wrap opacity-60 leading-relaxed max-h-[200px] overflow-y-auto scrollbar-hide">
            {chart}
          </pre>
        </div>
        
        <button 
          onClick={() => setError(null)}
          className="mt-8 font-mono text-[10px] underline decoration-accent/30 underline-offset-4 font-black uppercase hover:text-accent transition-colors"
        >
          Try Reload Diagnostic
        </button>
      </div>
    );
  }

  return (
    <div className="w-full flex justify-center bg-surface border border-ink/5 p-12 overflow-auto min-h-[400px] scrollbar-hide mission-grid">
      <div 
        key={chart} 
        ref={ref} 
        className="mermaid opacity-0 transition-opacity duration-700 [&.opacity-100]:opacity-100 select-none pb-20" 
        style={{ visibility: chart ? 'visible' : 'hidden' }}
      />
    </div>
  );
};

export default ThoughtTree;
