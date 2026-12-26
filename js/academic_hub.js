// Academic Resources Hub: Building Blocks, BibTeX Management & Cross-Reference Helpers

export const ACADEMIC_SNIPPETS = [
  {
    id: 'algorithm',
    category: 'Algorithms',
    title: 'Algorithm Block (algorithmic)',
    description: 'Structured pseudocode algorithm with inputs, outputs, and loop constructs.',
    code: `\\begin{algorithm}[htbp]
\\caption{Proposed Optimization Procedure}
\\label{alg:proposed}
\\begin{algorithmic}[1]
\\Require Input dataset $\\mathcal{D}$, learning rate $\\eta$
\\Ensure Trained parameters $\\theta^*$
\\State Initialize $\\theta_0 \\sim \\mathcal{N}(0, I)$
\\For{$t = 1, 2, \\dots, T$}
    \\State Compute gradient $g_t \\gets \\nabla_\\theta \\mathcal{L}(\\theta_{t-1}; \\mathcal{D})$
    \\State $\\theta_t \\gets \\theta_{t-1} - \\eta g_t$
\\EndFor
\\State \\Return $\\theta_T$
\\end{algorithmic}
\\end{algorithm}`
  },
  {
    id: 'subfigure',
    category: 'Figures',
    title: 'Two-Panel Subfigure (subcaption)',
    description: 'Side-by-side multi-panel figure with independent subcaptions and labels.',
    code: `\\begin{figure}[htbp]
\\centering
\\begin{subfigure}[b]{0.48\\linewidth}
    \\centering
    \\includegraphics[width=\\linewidth]{figures/panel_a.png}
    \\caption{Training convergence curve}
    \\label{fig:panel_a}
\\end{subfigure}
\\hfill
\\begin{subfigure}[b]{0.48\\linewidth}
    \\centering
    \\includegraphics[width=\\linewidth]{figures/panel_b.png}
    \\caption{Ablation sensitivity}
    \\label{fig:panel_b}
\\end{subfigure}
\\caption{Comparative performance across baseline and proposed configurations.}
\\label{fig:comparison}
\\end{figure}`
  },
  {
    id: 'theorem_proof',
    category: 'Math',
    title: 'Theorem & Proof Block',
    description: 'Formal theorem statement paired with a Q.E.D. proof environment.',
    code: `\\begin{theorem}\\label{thm:convergence}
Let $f: \\mathbb{R}^d \\to \\mathbb{R}$ be $L$-smooth and $\\mu$-strongly convex. With step size $\\eta \\le 1/L$, gradient descent converges linearly.
\\end{theorem}
\\begin{proof}
By $L$-smoothness, $f(x_{k+1}) \\le f(x_k) - \\frac{\\eta}{2} \\|\\nabla f(x_k)\\|_2^2$. Applying the Polyak-{\\L}ojasiewicz inequality yields the desired geometric decay.
\\end{proof}`
  },
  {
    id: 'cases_eq',
    category: 'Math',
    title: 'Piecewise Cases Equation',
    description: 'Piecewise mathematical definition inside numbered equation.',
    code: `\\begin{equation}\\label{eq:piecewise}
f(x) = \\begin{cases}
    \\alpha x + \\beta, & \\text{if } x \\ge 0, \\\\
    0, & \\text{otherwise.}
\\end{cases}
\\end{equation}`
  },
  {
    id: 'booktabs_table',
    category: 'Tables',
    title: 'Publication Table (booktabs)',
    description: 'Clean academic table skeleton using \\toprule, \\midrule, and \\bottomrule.',
    code: `\\begin{table}[htbp]
\\centering
\\caption{Quantitative Evaluation Summary}
\\label{tab:summary}
\\begin{tabular}{lccc}
\\toprule
\\textbf{Method} & \\textbf{Metric A} & \\textbf{Metric B} & \\textbf{Latency (ms)} \\\\
\\midrule
Baseline & -- & -- & -- \\\\
Proposed & -- & -- & -- \\\\
\\bottomrule
\\end{tabular}
\\end{table}`
  },
  {
    id: 'code_listing',
    category: 'Code',
    title: 'Source Code Listing (listings)',
    description: 'Formatted code block with caption and label for appendices or methods.',
    code: `\\begin{lstlisting}[language=Python, caption={Core pipeline routine}, label={lst:pipeline}]
def evaluate(model, batch):
    with torch.no_grad():
        return model(batch)
\\end{lstlisting}`
  },
  {
    id: 'ieee_bio',
    category: 'IEEE / Thesis',
    title: 'IEEE Author Biography',
    description: 'Standard IEEE Transactions author biography block.',
    code: `\\begin{IEEEbiography}[{\\includegraphics[width=1in,height=1.25in,clip,keepaspectratio]{figures/author.jpg}}]{Author Name}
received the B.Sc. degree in Computer Science and Engineering. Their research interests include distributed systems, machine learning, and formal verification.
\\end{IEEEbiography}`
  },
  {
    id: 'nomenclature',
    category: 'IEEE / Thesis',
    title: 'Nomenclature / Abbreviations Table',
    description: 'Clean thesis frontmatter list of acronyms and mathematical symbols.',
    code: `\\chapter*{List of Abbreviations}
\\addcontentsline{toc}{chapter}{List of Abbreviations}
\\begin{tabular}{ll}
\\textbf{BAETE} & Board of Accreditation for Engineering and Technical Education \\\\
\\textbf{OBE} & Outcome-Based Education \\\\
\\textbf{PO} & Program Outcome \\\\
\\textbf{WP} & Complex Engineering Problem \\\\
\\end{tabular}`
  }
];

export function buildManualBibtex({ type = 'article', key, author, title, venue, year, volume = '', pages = '' }) {
  const cleanKey = (key || 'ref1').replace(/[^a-zA-Z0-9_:-]/g, '');
  const venueField = (type === 'inproceedings' || type === 'conference') ? 'booktitle' : (type === 'book' ? 'publisher' : 'journal');
  const lines = [
    `@${type}{${cleanKey},`,
    `  author  = {${author || 'Author Name'}},`,
    `  title   = {${title || 'Document Title'}},`,
    `  ${venueField} = {${venue || 'Venue'}},`,
    `  year    = {${year || new Date().getFullYear()}},`
  ];
  if (volume) lines.push(`  volume  = {${volume}},`);
  if (pages) lines.push(`  pages   = {${pages}},`);
  lines[lines.length - 1] = lines[lines.length - 1].replace(/,$/, '');
  lines.push('}');
  return lines.join('\n');
}

export function removeBibEntryByKey(bibContent, targetKey) {
  if (!bibContent || !targetKey) return bibContent;
  const escapedKey = targetKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const startRe = new RegExp(`@\\w+\\s*\\{\\s*${escapedKey}\\s*,`);
  const match = startRe.exec(bibContent);
  if (!match) return bibContent;
  let idx = bibContent.indexOf('{', match.index);
  let depth = 0;
  for (; idx < bibContent.length; idx++) {
    if (bibContent[idx] === '{') depth++;
    else if (bibContent[idx] === '}') {
      depth--;
      if (depth === 0) {
        idx++;
        break;
      }
    }
  }
  const result = (bibContent.slice(0, match.index) + bibContent.slice(idx)).replace(/\n{3,}/g, '\n\n').trim();
  return result ? result + '\n' : '';
}

export async function searchAcademicLiterature(query) {
  const res = await fetch(`/api/academic/search?q=${encodeURIComponent(query)}`);
  return await res.json();
}
