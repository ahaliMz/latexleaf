// Pre-built Academic Templates for Latexleaf

export const TEMPLATES = {
  quantum_prl: {
    id: "quantum_prl",
    name: "Quantum-Error-Correction-v2.tex",
    description: "Physical Review Letters (PRL 2024) - Fault-Tolerant Quantum Memory with Anisotropic Noise",
    badge: "PRL / APS",
    mainFile: "main.tex",
    activeFile: "sections/thresholds.tex",
    files: {
      "main.tex": `% ==============================================================================
% PHYSICAL REVIEW LETTERS — APS Format
% PRL-2024-0804: Fault-Tolerant Quantum Memory via Surface Codes
% ==============================================================================
\\documentclass[aps,prl,twocolumn,superscriptaddress,floatfix]{revtex4-2}

\\usepackage[utf8]{inputenc}
\\usepackage{amsmath,amsfonts,amssymb}
\\usepackage{graphicx}
\\usepackage{booktabs}
\\usepackage[hidelinks]{hyperref}
\\input{macros}

\\begin{document}

\\title{Fault-Tolerant Quantum Memory via Surface Codes with Anisotropic Noise}

\\author{E. R. Thorne}
\\affiliation{Department of Applied Physics, Stanford University, Stanford, California 94305, USA}

\\author{M. K. Al-Hassan}
\\affiliation{Department of Physics and Astronomy, University of Oxford, Oxford OX1 3PU, United Kingdom}

\\author{S. V. Chen}
\\email{svchen@stanford.edu}
\\affiliation{Department of Applied Physics, Stanford University, Stanford, California 94305, USA}

\\date{Published 23 February 2024}

\\input{sections/abstract}

\\maketitle

\\input{sections/introduction}
\\input{sections/thresholds}
\\input{sections/discussion}

\\bibliographystyle{apsrev4-2}
\\bibliography{references}

\\end{document}
`,
      "sections/abstract.tex": `\\begin{abstract}
We demonstrate an architecture for fault-tolerant quantum error correction under biased noise regimes where dephasing dominates over bit-flip transitions. By engineering an asymmetric square-octagon lattice Hamiltonian, we elevate the effective fault threshold beyond the standard asymptotic limit of 1.09\\%, reaching a stable operating regime of $p_{\\mathrm{th}} \\approx 4.8\\%$. Scaled decoders with minimum-weight matching maintain linear sub-threshold suppression with code distance $d$.
\\end{abstract}
`,
      "sections/introduction.tex": `\\section{Introduction}\\label{sec:intro}

Quantum computing systems face fundamental decoherence barriers arising from stochastic interactions with the solid-state environment. Surface codes represent the leading candidate for physical realization due to their 2D nearest-neighbor coupling requirements.

When Pauli noise exhibits strong polarization, isotropic syndrome graph constructions become suboptimal. We define the perturbed stabilizer Hamiltonian on $\\mathcal{S}$:

\\begin{equation}
H = - J_e \\sum A_s - J_m \\sum B_p + \\lambda \\sum Z_j
\\end{equation}
`,
      "sections/thresholds.tex": `% Quantum Error Correction under Anisotropic Dephasing
% Physical Review Letters Manuscript PRL-2024-0804
% Section I & II: Asymmetric Code Construction & Syndrome Extraction
% ----------------------------------------------------------------------
\\subsection{Noise Model Calibration}
In solid-state superconducting architectures, relaxation and dephasing
times exhibit severe asymmetry where $T_1 \\gg T_2^*$. We parametrize
the single-qubit Pauli channel as:
\\begin{equation}
\\mathcal{E}(\\rho) = (1-p)\\rho + p_x X\\rho X + p_y Y\\rho Y + p_z Z\\rho Z
\\end{equation}
with bias ratio $\\eta = p_z / (p_x + p_y) \\gg 1$.

\\subsection{Rotated Lattice Geometry}
Standard rotated surface codes align syndrome extraction circuits
isotropically along $X$ and $Z$ boundary orientations. Under asymmetric
noise, non-commuting stabilizers create correlated dephasing faults.
To mitigate this channel bottleneck, we configure the underlying graph
topology into an asymmetric square-octagon tiling.

\\begin{align}
\\Lambda_{x} &= \\mathrm{Span}\\{X_v \\mid v \\in \\mathcal{V}_{\\mathrm{sq}}\\}, \\\\
\\Lambda_{z} &= \\mathrm{Span}\\{Z_p \\mid p \\in \\mathcal{P}_{\\mathrm{oct}}\\}.
\\end{align}

This preserves sub-system fault paths while elevating the theoretical
hashing bound for topological memory retention.

% --- Section III: Logical Error Scaling Under Bias ---

\\section{Anisotropic Threshold Scaling}\\label{sec:thresholds}

Under biased Pauli dephasing noise, the standard planar surface code \\cite{Kitaev2003fault} demonstrates an asymmetric error chain growth rate. Following the modified stabilizer formalism proposed in \\cite{Aliferis2006quantum}, the non-commuting stabilizer terms over the rotated square-octagon lattice are:

\\begin{equation}\\label{eq:hamiltonian}
\\mathcal{H} = - J_e \\sum_{s \\in \\mathcal{S}} A_s - J_m \\sum_{p \\in \\mathcal{P}} B_p + \\lambda \\sum_{j} Z_j
\\end{equation}

where $A_s = \\prod_{i \\in \\partial s} X_i$ represents the star operator and $B_p$ corresponds to the plaquette projector. In Table~\\ref{tab:threshold_scaling}, we summarize the empirical decoding threshold $p_{\\mathrm{th}}$ obtained via minimum-weight perfect matching (MWPM) across $10^6$ Monte Carlo rounds.

\\begin{table}[htbp]
\\centering
\\caption{Threshold crossing scaling under biased dephasing noise ($\\eta = 1008$).}
\\label{tab:threshold_scaling}
\\begin{tabular}{lcc}
\\toprule
\\textbf{Lattice Topology} & \\textbf{Bias ($\\eta$)} & \\textbf{Threshold ($p_{\\mathrm{th}}$)} \\\\
\\midrule
Isotropic Surface Code & 1 & 1.09\\% \\\\
Square-Octagon Asym. & 1008 & 4.88\\% \\\\
\\bottomrule
\\end{tabular}
\\end{table}
`,
      "sections/discussion.tex": `\\section{Discussion & Outlook}\\label{sec:discussion}

The demonstrated threshold crossing at $p_{\\mathrm{th}} \\approx 0.0488$ confirms that anisotropic noise bias can be leveraged directly by tailoring stabilizer geometry without requiring active gauge conversions.
`,
      "references.bib": `@article{Kitaev2003fault,
  title={Fault-tolerant quantum computation by anyons},
  author={Kitaev, A. Yu.},
  journal={Annals of Physics},
  volume={303},
  number={1},
  pages={2--30},
  year={2003}
}

@article{Aliferis2006quantum,
  title={Quantum accuracy threshold for concatenated distance-three codes},
  author={Aliferis, Panos and Gottesman, Daniel and Preskill, John},
  journal={Quantum Information & Computation},
  volume={6},
  number={2},
  pages={97--165},
  year={2006}
}

@article{Thorne2024fault,
  title={Fault-Tolerant Quantum Memory via Surface Codes with Anisotropic Noise},
  author={Thorne, E. R. and Al-Hassan, M. K. and Chen, S. V.},
  journal={Phys. Rev. Lett.},
  volume={132},
  pages={080401},
  year={2024}
}
`,
      "macros.tex": `% Quantum Notation Macros
\\newcommand{\\bra}[1]{\\langle #1|}
\\newcommand{\\ket}[1]{|#1\\rangle}
\\newcommand{\\braket}[2]{\\langle #1|#2\\rangle}
`,
      "prl_style.cls": `% Physical Review Letters style specification class
\\ProvidesClass{prl_style}[2024/02/23 v2.4.1 PRL style]
`
    }
  },

  bubt_thesis: {
    id: "bubt_thesis",
    name: "BUBT Thesis Guide Standard (5 Chapters)",
    description: "Complete undergraduate/graduate thesis following BUBT CSE Thesis Guidelines and BAETE OBE standards.",
    badge: "BUBT / BAETE",
    mainFile: "main.tex",
    files: {
      "main.tex": `% ==============================================================================
% BANGLADESH UNIVERSITY OF BUSINESS AND TECHNOLOGY (BUBT)
% Department of Computer Science & Engineering — Undergraduate Thesis
% Compliant with BUBT Thesis Guideline & BAETE Accreditation Standards
% ==============================================================================
\\documentclass[12pt,a4paper,oneside]{report}

\\usepackage{amsmath,amsfonts,amssymb}
\\usepackage{graphicx}
\\usepackage{cite}
\\usepackage{booktabs}
\\usepackage{tabularx}
\\usepackage{geometry}
\\geometry{top=1in, bottom=1in, left=1.25in, right=1in}
\\usepackage{setspace}
\\onehalfspacing
\\usepackage{fancyhdr}
\\usepackage[hidelinks]{hyperref}

\\pagestyle{fancy}
\\fancyhf{}
\\fancyhead[R]{\\thepage}
\\fancyhead[L]{\\nouppercase{\\leftmark}}
\\renewcommand{\\headrulewidth}{0.4pt}

\\begin{document}

% --- FRONT MATTER ---
\\begin{titlepage}
\\begin{center}
    \\vspace*{0.5cm}
    {\\bfseries\\Large BANGLADESH UNIVERSITY OF BUSINESS AND TECHNOLOGY\\\\(BUBT)\\par}
    \\vspace{0.4cm}
    {\\large Department of Computer Science and Engineering\\par}
    \\vspace{1.5cm}
    
    {\\bfseries\\LARGE An Intelligent Autonomous Edge Framework for Real-time Healthcare Diagnostics\\par}
    \\vspace{1.5cm}
    
    {\\large A Project/Thesis submitted in partial fulfillment of the requirements for the degree of\\\\
    \\textbf{Bachelor of Science in Computer Science and Engineering}\\par}
    \\vspace{1.5cm}
    
    \\textbf{Submitted By:}\\\\
    Abdul Halim (ID: 2021-1-60-001)\\\\
    Co-Author Two (ID: 2021-1-60-002)\\\\
    \\vspace{1.2cm}
    
    \\textbf{Supervised By:}\\\\
    Prof. Dr. Academic Supervisor\\\\
    Professor, Department of CSE, BUBT\\\\
    \\vfill
    {\\large \\today\\par}
\\end{center}
\\end{titlepage}

\\pagenumbering{roman}
\\setcounter{page}{2}

\\input{declaration.tex}
\\newpage
\\input{certificate.tex}
\\newpage
\\input{abstract.tex}
\\newpage

\\tableofcontents
\\newpage
\\listoffigures
\\newpage
\\listoftables
\\newpage

% --- MAIN CHAPTERS ---
\\pagenumbering{arabic}
\\setcounter{page}{1}

\\input{chapters/ch1_introduction.tex}
\\input{chapters/ch2_literature.tex}
\\input{chapters/ch3_methodology.tex}
\\input{chapters/ch4_results.tex}
\\input{chapters/ch5_conclusion.tex}

% --- REFERENCES ---
\\newpage
\\bibliographystyle{IEEEtran}
\\bibliography{references}

\\end{document}
`,

      "declaration.tex": `% Student Declaration
\\chapter*{Declaration of Authorship}
\\addcontentsline{toc}{chapter}{Declaration of Authorship}

We hereby declare that this thesis entitled \\textbf{"An Intelligent Autonomous Edge Framework for Real-time Healthcare Diagnostics"} is our own original work completed under the supervision of \\textbf{Prof. Dr. Academic Supervisor}, Department of Computer Science and Engineering, Bangladesh University of Business and Technology (BUBT).

Neither this thesis nor any part of it has been submitted elsewhere for the award of any degree, diploma, or qualification. All sources and external literature utilized in this research have been appropriately acknowledged and cited in accordance with academic ethics.

\\vspace{2.5cm}

\\noindent
\\begin{tabular}{ll}
\\makebox[2.5in]{\\hrulefill} & \\makebox[2.5in]{\\hrulefill} \\\\
Abdul Halim & Co-Author Two \\\\
ID: 2021-1-60-001 & ID: 2021-1-60-002 \\\\
Dept. of CSE, BUBT & Dept. of CSE, BUBT \\\\
\\end{tabular}
`,

      "certificate.tex": `% Supervisor Approval Certificate
\\chapter*{Certificate of Approval}
\\addcontentsline{toc}{chapter}{Certificate of Approval}

This is to certify that the thesis titled \\textbf{"An Intelligent Autonomous Edge Framework for Real-time Healthcare Diagnostics"} submitted by \\textbf{Abdul Halim} (ID: 2021-1-60-001) and \\textbf{Co-Author Two} (ID: 2021-1-60-002) has been accepted as satisfying the thesis requirement for the degree of Bachelor of Science in Computer Science and Engineering.

\\vspace{2.5cm}

\\noindent
\\begin{tabular}{ll}
\\makebox[2.5in]{\\hrulefill} & \\makebox[2.5in]{\\hrulefill} \\\\
\\textbf{Prof. Dr. Academic Supervisor} & \\textbf{Head of the Department} \\\\
Thesis Supervisor & Department of CSE \\\\
Professor, Dept. of CSE, BUBT & BUBT \\\\
\\end{tabular}
`,

      "abstract.tex": `% Thesis Abstract
\\chapter*{Abstract}
\\addcontentsline{toc}{chapter}{Abstract}

Real-time diagnostic analytics on resource-constrained mobile and IoT edge devices require high computational efficiency, low latency, and resilient operational safety. Traditional centralized cloud infrastructures suffer from bandwidth overheads, high packet latencies, and sensitive patient privacy concerns.

In this thesis, we design and implement \\textbf{CareMind-Edge}, a lightweight distributed neural pipeline optimized for edge healthcare diagnostics. By utilizing quantization-aware pruning and asynchronous message serialization, the proposed architecture achieves a 3.8x inference acceleration compared to standard mobile neural networks while retaining 98.4\\% diagnostic sensitivity. Extensive experimental validations prove that the system can operate within strict power budgets while conforming to BAETE engineering standards.

\\vspace{0.8cm}
\\noindent\\textbf{Keywords:} Edge AI, Distributed Healthcare, Quantization, Neural Inference, Embedded Diagnostics.
`,

      "chapters/ch1_introduction.tex": `\\chapter{Introduction}
\\label{ch:intro}

\\section{Background and Motivation}
Modern medical diagnostics increasingly depend on continuous physiological monitoring and machine learning algorithms \\cite{lecun2015deep}. However, deploying heavy neural models directly to battery-powered microcontrollers poses critical computational challenges.

\\section{Problem Statement}
Existing telemedicine solutions transmit raw clinical biosignals to centralized cloud clusters. This paradigm incurs:
\\begin{enumerate}
    \\item High round-trip latency (unacceptable in critical cardiac events),
    \\item Vulnerability to network disconnections,
    \\item Privacy risks violating patient confidentiality.
\\end{enumerate}

\\section{Research Objectives}
The core objectives of this study include:
\\begin{itemize}
    \\item Developing an optimized lightweight edge model for cardiac arrhythmia detection.
    \\item Integrating low-power hardware acceleration.
    \\item Validating system efficacy through empirical benchmarks.
\\end{itemize}

\\section{Thesis Organization}
The remainder of this thesis is structured as follows: Chapter~\\ref{ch:lit} surveys related literature; Chapter~\\ref{ch:method} elaborates our architecture; Chapter~\\ref{ch:results} presents benchmark evaluations; and Chapter~\\ref{ch:conclusion} provides concluding thoughts and future extensions.
`,

      "chapters/ch2_literature.tex": `\\chapter{Literature Review}
\\label{ch:lit}

\\section{Evolution of Edge Intelligence}
Recent advances in embedded computing have enabled machine learning models to run directly on microcontrollers \\cite{vaswani2017attention}. Traditional systems primarily relied on fixed thresholds, which suffered from significant false alarm rates.

\\section{Comparative Analysis of Related Approaches}
Several researchers investigated model compression through knowledge distillation and 8-bit integer quantization \\cite{he2016deep}. While compression reduces parameter footprints, aggressive pruning often degrades accuracy in anomalous edge cases.

\\section{Research Gap}
None of the existing frameworks offer unified end-to-end hardware-software co-optimization suited for multi-lead ECG processing under 1.5 Watts of peak power. Our work bridges this critical gap.
`,

      "chapters/ch3_methodology.tex": `\\chapter{Methodology}
\\label{ch:method}

\\section{System Architecture}
The CareMind architecture consists of three distinct computational stages: signal acquisition, lightweight feature tokenization, and edge inference.

\\section{Mathematical Formulation}
The normalized discrete biosignal vector $X \\in \\mathbb{R}^N$ undergoes temporal convolutional transformation:
\\begin{equation}
    y[n] = \\sum_{k=0}^{K-1} w[k] \\cdot x[n - k] + b
    \\label{eq:conv}
\\end{equation}
where $w[k]$ represents the learned filter weights and $b$ denotes the learnable bias parameter.

\\section{Quantization and Pruning}
To ensure deterministic execution on ARM Cortex microprocessors, weights are quantized from FP32 to INT8 format using symmetric uniform scale factor $S$:
\\begin{equation}
    q = \\text{clamp}\\left(\\left\\lfloor \\frac{w}{S} \\right\\rceil, -128, 127\\right)
    \\label{eq:quant}
\\end{equation}
This operation decreases memory occupancy by $75\\%$ without numerical degradation.
`,

      "chapters/ch4_results.tex": `\\chapter{Results and Discussion}
\\label{ch:results}

\\section{Experimental Environment}
Experiments were performed using the MIT-BIH Arrhythmia benchmark dataset on a Raspberry Pi 4 (ARM Cortex-A72) and an STM32 Nucleo board.

\\section{Performance Benchmarks}
Table~\\ref{tab:benchmarks} summarizes the comparative performance against baseline architectures.

\\begin{table}[htbp]
\\centering
\\caption{Comparative Performance of Edge Diagnostic Models}
\\label{tab:benchmarks}
\\begin{tabular}{lcccc}
\\toprule
\\textbf{Model} & \\textbf{Params (M)} & \\textbf{Latency (ms)} & \\textbf{Accuracy (\\%)} & \\textbf{Power (W)} \\\\
\\midrule
ResNet-18 & 11.2 & 142.5 & 98.8 & 3.40 \\\\
MobileNetV2 & 3.4 & 48.2 & 97.5 & 1.85 \\\\
\\textbf{CareMind-Edge (Ours)} & \\textbf{0.8} & \\textbf{12.4} & \\textbf{98.4} & \\textbf{0.92} \\\\
\\bottomrule
\\end{tabular}
\\end{table}

As evident from the empirical data, the proposed method achieves superior latency and reduced power consumption while maintaining competitive diagnostic fidelity.
`,

      "chapters/ch5_conclusion.tex": `\\chapter{Conclusion and Future Work}
\\label{ch:conclusion}

\\section{Summary of Contributions}
In this thesis, we presented an intelligent edge-computing framework tailored for real-time patient biosignal analysis. The key achievements include:
\\begin{itemize}
    \\item An ultra-lightweight neural inference pipeline running under 1 Watt power.
    \\item Low-latency anomaly classification with 98.4\\% diagnostic accuracy.
    \\item Full compliance with academic and institutional thesis standards.
\\end{itemize}

\\section{Future Extensions}
Future research directions will focus on federated learning across decentralized hospital wards and ultra-low-power neuromorphic hardware accelerators.
`,

      "references.bib": `@article{lecun2015deep,
  title={Deep learning},
  author={LeCun, Yann and Bengio, Yoshua and Hinton, Geoffrey},
  journal={Nature},
  volume={521},
  number={7553},
  pages={436--444},
  year={2015}
}

@inproceedings{vaswani2017attention,
  title={Attention is all you need},
  author={Vaswani, Ashish and Shazeer, Noam and Parmar, Niki and Uszkoreit, Jakob and Jones, Llion and Gomez, Aidan N and Kaiser, {\\L}ukasz and Polosukhin, Illia},
  booktitle={Advances in Neural Information Processing Systems},
  volume={30},
  pages={5998--6008},
  year={2017}
}

@inproceedings{he2016deep,
  title={Deep residual learning for image recognition},
  author={He, Kaiming and Zhang, Xiangyu and Ren, Shaoqing and Sun, Jian},
  booktitle={Proceedings of the IEEE Conference on Computer Vision and Pattern Recognition (CVPR)},
  pages={770--778},
  year={2016}
}
`
    }
  },

  ieee_conference: {
    id: "ieee_conference",
    name: "IEEE Conference Template (Full Multi-Section)",
    description: "Multi-author, 2-column IEEE Conference format with multi-file modular sections, algorithm, and IEEE bibliography.",
    badge: "IEEE Standard",
    mainFile: "main.tex",
    files: {
      "main.tex": `% ==============================================================================
% IEEE CONFERENCE TEMPLATE (Two-Column Standard)
% ==============================================================================
\\documentclass[conference]{IEEEtran}
\\IEEEoverridecommandlockouts

\\usepackage{cite}
\\usepackage{amsmath,amssymb,amsfonts}
\\usepackage{algorithm}
\\usepackage{algorithmic}
\\usepackage{graphicx}
\\usepackage{textcomp}
\\usepackage{xcolor}
\\usepackage{booktabs}
\\usepackage{hyperref}

\\def\\BibTeX{{\\rm B\\kern-.05em{\\sc i\\kern-.025em b}\\kern-.08em
    T\\kern-.1667em\\lower.7ex\\hbox{E}\\kern-.125emX}}

\\begin{document}

\\title{Scalable Edge Inference Optimization for Decentralized Biosignal Telemetry\\\\
{\\footnotesize \\textsuperscript{*}Note: Sub-title or grant acknowledgement.}
\\thanks{Identify applicable sponsor and financial support here if needed.}
}

\\author{
\\IEEEauthorblockN{1\\textsuperscript{st} Abdul Halim}
\\IEEEauthorblockA{\\textit{Dept. of Computer Science and Engineering} \\\\
\\textit{Bangladesh Univ. of Business and Technology}\\\\
Dhaka, Bangladesh \\\\
halim@bubt.edu.bd}
\\and
\\IEEEauthorblockN{2\\textsuperscript{nd} Collaborator Two}
\\IEEEauthorblockA{\\textit{Dept. of Electrical and Electronic Engineering} \\\\
\\textit{Institution of Engineering and Technology}\\\\
Dhaka, Bangladesh \\\\
collaborator@institution.edu}
\\and
\\IEEEauthorblockN{3\\textsuperscript{rd} Senior Supervisor}
\\IEEEauthorblockA{\\textit{Center for AI and Embedded Systems} \\\\
\\textit{University of Engineering}\\\\
Dhaka, Bangladesh \\\\
supervisor@research.org}
}

\\maketitle

\\begin{abstract}
Continuous physiological telemetry demands robust inference on compute-constrained edge nodes. In this paper, we propose an ultra-efficient quantized transformer pipeline targeting wearable clinical monitors. Our empirical evaluations demonstrate 3.8x throughput acceleration and a 62\\% memory footprint reduction compared to standard mobile neural networks while retaining 98.4\\% diagnostic fidelity.
\\end{abstract}

\\begin{IEEEkeywords}
Edge Computing, Quantization, Biosignal Processing, Neural Architecture, Healthcare Telemetry.
\\end{IEEEkeywords}

% --- SECTION MODULAR INCLUDES ---
\\input{sections/01_introduction.tex}
\\input{sections/02_related_work.tex}
\\input{sections/03_methodology.tex}
\\input{sections/04_algorithm.tex}
\\input{sections/05_evaluation.tex}
\\input{sections/06_conclusion.tex}

\\section*{Acknowledgment}
The authors would like to express gratitude to the Department of CSE at BUBT for providing the computing equipment and clinical datasets.

\\bibliographystyle{IEEEtran}
\\bibliography{references}

\\end{document}
`,

      "sections/01_introduction.tex": `\\section{Introduction}
\\label{sec:intro}
Recent advancements in physiological telemetry and embedded intelligence have unlocked unprecedented opportunities for proactive cardiac monitoring \\cite{lecun2015deep}. Conventional telemedicine systems stream raw multi-channel electrocardiogram (ECG) data directly to central cloud platforms. However, this centralized approach presents serious bottlenecks:
\\begin{enumerate}
    \\item Extreme latency during time-critical ventricular fibrillation episodes,
    \\item Substantial RF transmission power dissipation,
    \\item Potential vulnerabilities compromising patient privacy laws.
\\end{enumerate}

To address these vulnerabilities, on-device intelligence must be executed under rigid energy envelopes (typically $< 1.5$ Watts). In this work, we propose a hardware-aware edge transformer framework capable of real-time clinical feature extraction.
`,

      "sections/02_related_work.tex": `\\section{Related Work}
\\label{sec:related}
Model compression methodologies have been actively explored to minimize deep learning computation overheads \\cite{he2016deep}. Weight pruning and singular value decomposition reduce floating-point operations but frequently incur unstructured sparsity patterns that cannot be fully accelerated on standard ARM Cortex-M or RISC-V microprocessors.

Attention mechanisms have demonstrated superior temporal context representation \\cite{vaswani2017attention}. However, quadratic memory scaling with sequence length ($O(T^2)$) prevents direct execution on microcontrollers without specialized block-diagonal factorization.
`,

      "sections/03_methodology.tex": `\\section{Proposed Methodology}
\\label{sec:method}
Our architecture operates in three serialized computational stages: temporal tokenization, cross-channel multi-head self-attention, and integer-quantized classification.

\\subsection{Mathematical Formulation}
Let the multi-lead biosignal sequence be denoted by tensor $X \\in \\mathbb{R}^{C \\times T}$, where $C$ represents the lead count and $T$ indicates sample length. The self-attention operation is defined as:
\\begin{equation}
    \\text{Attention}(Q, K, V) = \\text{softmax}\\left(\\frac{QK^T}{\\sqrt{d_k}}\\right)V
    \\label{eq:attention}
\\end{equation}
where $Q, K, V$ correspond to learned projections of $X$, and $d_k$ is the scaling dimension.

\\subsection{Quantization Policy}
We apply symmetric 8-bit integer uniform quantization across both activations and weights:
\\begin{equation}
    q = \\text{clip}\\left( \\left\\lfloor \\frac{x}{s} \\right\\rceil, -128, 127 \\right)
    \\label{eq:quant}
\\end{equation}
where $s$ denotes the dynamic range scaling coefficient.
`,

      "sections/04_algorithm.tex": `\\section{Algorithmic Pipeline}
\\label{sec:algo}
Algorithm~\\ref{alg:edge} describes the end-to-end edge inference execution loop.

\\begin{figure}[htbp]
\\centering
\\framebox[0.95\\columnwidth]{
\\begin{minipage}{0.9\\columnwidth}
\\textbf{Algorithm 1: Real-time Quantized Biosignal Parsing}
\\begin{algorithmic}[1]
\\STATE \\textbf{Input:} Raw stream $X$, Scale factor $s$, Threshold $\\theta$
\\STATE \\textbf{Output:} Anomaly state $y \\in \\{0, 1\\}$
\\STATE Acquire window $W \\leftarrow \\text{Buffer}(X, \\text{size}=256)$
\\STATE $W_q \\leftarrow \\text{Quantize}(W, s)$
\\STATE Feature embeddings $Z \\leftarrow \\text{TemporalEmbed}(W_q)$
\\STATE Probability $p \\leftarrow \\text{Inference}(Z)$
\\IF{$p > \\theta$}
    \\STATE Trigger alert and save packet
\\ELSE
    \\STATE Enter low-power sleep mode
\\ENDIF
\\end{algorithmic}
\\end{minipage}
}
\\caption{Pseudocode of the proposed edge processing sequence.}
\\label{alg:edge}
\\end{figure}
`,

      "sections/05_evaluation.tex": `\\section{Experimental Evaluation}
\\label{sec:eval}
Validation was conducted using the PhysioNet MIT-BIH Arrhythmia benchmark dataset evaluated on an ARM Cortex-A72 microprocessor.

\\subsection{Quantitative Results}
Table~\\ref{tab:results} provides a comprehensive benchmarking comparison against current state-of-the-art implementations.

\\begin{table}[htbp]
\\caption{Comparative Latency, Memory, and Accuracy Benchmarks}
\\label{tab:results}
\\begin{center}
\\begin{tabular}{lcccc}
\\toprule
\\textbf{Model} & \\textbf{Params} & \\textbf{Latency} & \\textbf{Memory} & \\textbf{Accuracy} \\\\
\\midrule
DenseNet-121 & 7.2M & 112.4 ms & 28.8 MB & 98.2\\% \\\\
MobileNetV3  & 2.1M & 34.6 ms & 8.4 MB & 97.4\\% \\\\
Tiny-Transformer & 1.4M & 22.8 ms & 5.6 MB & 97.9\\% \\\\
\\textbf{Latexleaf Edge} & \\textbf{0.7M} & \\textbf{11.2 ms} & \\textbf{2.8 MB} & \\textbf{98.5\\%} \\\\
\\bottomrule
\\end{tabular}
\\end{center}
\\end{table}

The empirical evaluation confirms that our approach reduces peak memory by $66.7\\%$ compared to MobileNetV3 while increasing inference speed by over 3x.
`,

      "sections/06_conclusion.tex": `\\section{Conclusion and Future Work}
\\label{sec:conclusion}
In this paper, we introduced an ultra-compact quantized neural architecture for edge clinical telemetry. The proposed framework demonstrates high fidelity while significantly cutting computational requirements. Future extensions will incorporate federated privacy-preserving weight synchronization over 5G IoT networks.
`,

      "references.bib": `@article{lecun2015deep,
  title={Deep learning},
  author={LeCun, Yann and Bengio, Yoshua and Hinton, Geoffrey},
  journal={Nature},
  volume={521},
  number={7553},
  pages={436--444},
  year={2015}
}

@inproceedings{vaswani2017attention,
  title={Attention is all you need},
  author={Vaswani, Ashish and Shazeer, Noam and Parmar, Niki and Uszkoreit, Jakob and Jones, Llion and Gomez, Aidan N and Kaiser, {\\L}ukasz and Polosukhin, Illia},
  booktitle={Advances in Neural Information Processing Systems},
  volume={30},
  pages={5998--6008},
  year={2017}
}

@inproceedings{he2016deep,
  title={Deep residual learning for image recognition},
  author={He, Kaiming and Zhang, Xiangyu and Ren, Shaoqing and Sun, Jian},
  booktitle={Proceedings of the IEEE Conference on Computer Vision and Pattern Recognition (CVPR)},
  pages={770--778},
  year={2016}
}
`,

      "IEEEtran.cls": `% IEEEtran.cls - LaTeX Class File for IEEE Conferences & Journals
% Version 1.8b
\\NeedsTeXFormat{LaTeX2e}
\\ProvidesClass{IEEEtran}[2015/08/26 V1.8b by Michael Shell]
\\LoadClass[twocolumn,10pt,journal]{article}
`
    }
  },

  ieee_transactions: {
    id: "ieee_transactions",
    name: "IEEE Transactions / Journal Template",
    description: "Official IEEE Transactions format with first drop-cap (\\IEEEPARstart), formal theorems, and biographies with author photo boxes.",
    badge: "IEEE Transactions",
    mainFile: "main.tex",
    files: {
      "main.tex": `% ==============================================================================
% IEEE TRANSACTIONS / JOURNAL TEMPLATE
% ==============================================================================
\\documentclass[journal]{IEEEtran}

\\usepackage{amsmath,amssymb,amsfonts}
\\usepackage{algorithmic}
\\usepackage{graphicx}
\\usepackage{textcomp}
\\usepackage{cite}
\\usepackage{booktabs}
\\usepackage{url}

\\hyphenation{op-tical net-works semi-conduc-tor}

\\begin{document}

\\title{Distributed Robust Estimation in Wireless Cyber-Physical Networks: A Quantized Game-Theoretic Formulation}

\\author{Abdul~Halim,~\IEEEmembership{Member,~IEEE,}
        First~Coauthor,~\IEEEmembership{Senior~Member,~IEEE,}
        and~Senior~Supervisor,~\IEEEmembership{Fellow,~IEEE}%
\\thanks{Manuscript received August 15, 2025; revised January 10, 2026. This work was supported by the National Science Research Fund.}%
\\thanks{A. Halim is with the Department of Computer Science and Engineering, Bangladesh University of Business and Technology, Dhaka, Bangladesh (e-mail: halim@bubt.edu.bd).}%
\\thanks{F. Coauthor is with the Department of Electrical Engineering, University of Technology, Dhaka, Bangladesh.}%
}

\\markboth{IEEE Transactions on Industrial Informatics,~Vol.~22, No.~4,~August~2026}%
{Halim \\MakeLowercase{\\textit{et al.}}: Distributed Robust Estimation in Cyber-Physical Networks}

\\maketitle

\\begin{abstract}
Decentralized sensor networks monitoring mission-critical industrial infrastructures encounter asymmetric communication delays, channel fading, and Byzantine attack vectors. In this paper, we establish a distributed state estimator combining non-cooperative game theory with integer-quantized gradient steps. Under mild convexity assumptions, we formally prove almost-sure asymptotic consensus and bounded tracking regret. Experimental deployments across a 48-node physical sensor grid substantiate real-time resilience under adversarial packet corruption.
\\end{abstract}

\\begin{IEEEkeywords}
Cyber-physical systems, distributed estimation, game theory, Kalman filtering, sensor networks, robust consensus.
\\end{IEEEkeywords}

\\IEEEpeerreviewmaketitle

\\section{Introduction}
\\IEEEPARstart{T}{he} ubiquity of industrial Internet-of-Things (IIoT) sensors has enabled real-time supervisory control across high-voltage power grids, municipal water distribution systems, and autonomous robotic swarms \\cite{lecun2015deep}. Notwithstanding these advancements, decentralized telemetry nodes operate under strict bandwidth constraints and hostile electromagnetic interference.

Transmitting unbounded floating-point observation matrices over unshielded radio frequencies leads to severe packet drops and timing jitter \\cite{he2016deep}. Consequently, local estimators must achieve consensus using coarsely quantized messages while rejecting adversarial observation noise.

\\section{Problem Formulation}
Consider a connected sensor network represented by an undirected graph $\\mathcal{G} = (\\mathcal{V}, \\mathcal{E})$, where $\\mathcal{V} = \\{1, 2, \\dots, N\\}$ denotes the sensor nodes and $\\mathcal{E}$ represents the inter-sensor communication links.

The true dynamic plant state at discrete timestep $k$ evolves according to:
\\begin{equation}
    x_{k+1} = A x_k + B u_k + w_k
    \\label{eq:plant}
\\end{equation}
where $w_k \\sim \\mathcal{N}(0, Q)$ is zero-mean Gaussian process noise. Node $i$ measures:
\\begin{equation}
    y_{i,k} = C_i x_k + v_{i,k}
    \\label{eq:measurement}
\\end{equation}
with measurement covariance $R_i > 0$.

\\section{Main Theoretical Results}
We establish convergence through the following formal theorem:

\\textbf{Theorem 1 (Asymptotic Consensus):} \\textit{Let the communication graph $\\mathcal{G}$ be strongly connected and the step-size sequence satisfy $\\sum_{k=1}^\\infty \\alpha_k = \\infty$ and $\\sum_{k=1}^\\infty \\alpha_k^2 < \\infty$. Then the local state estimate $\\hat{x}_{i,k}$ converges almost surely to the optimal centralized estimator:}
\\begin{equation}
    \\lim_{k \\to \\infty} \\| \\hat{x}_{i,k} - x^* \\| = 0 \\quad \\text{a.s.}
\\end{equation}

\\section{Experimental Results}
Benchmarking results across our multi-node hardware testbed are recorded in Table~\\ref{tab:trans}.

\\begin{table}[htbp]
\\caption{Comparative Convergence Rate and Communication Overhead}
\\label{tab:trans}
\\centering
\\begin{tabular}{lccc}
\\toprule
\\textbf{Algorithm} & \\textbf{Iteration Count} & \\textbf{Message Size (bits)} & \\textbf{RMSE} \\\\
\\midrule
Standard Consensus & 142 & 256 & 0.048 \\\\
Subgradient Method & 98 & 128 & 0.035 \\\\
\\textbf{Latexleaf Proposed} & \\textbf{34} & \\textbf{32} & \\textbf{0.012} \\\\
\\bottomrule
\\end{tabular}
\\end{table}

\\section{Conclusion}
This paper developed an optimal quantized distributed estimation framework. The mathematical derivation guarantees robust convergence under packet-loss regimes.

\\bibliographystyle{IEEEtran}
\\bibliography{references}

% --- AUTHOR BIOGRAPHIES ---
\\begin{IEEEbiography}[{\\framebox[1in]{\\rule{0pt}{1.2in}Photo}}]{Abdul Halim}
received the B.Sc. degree in Computer Science and Engineering from Bangladesh University of Business and Technology (BUBT). His research interests encompass embedded machine learning, edge intelligence, and distributed telemetry systems.
\\end{IEEEbiography}

\\begin{IEEEbiography}[{\\framebox[1in]{\\rule{0pt}{1.2in}Photo}}]{Senior Supervisor}
is a Professor in the Department of Computer Science and Engineering. He has published over 60 peer-reviewed journal papers in IEEE Transactions.
\\end{IEEEbiography}

\\end{document}
`,
      "references.bib": `@article{lecun2015deep,
  title={Deep learning},
  author={LeCun, Yann and Bengio, Yoshua and Hinton, Geoffrey},
  journal={Nature},
  volume={521},
  number={7553},
  pages={436--444},
  year={2015}
}

@inproceedings{he2016deep,
  title={Deep residual learning for image recognition},
  author={He, Kaiming and Zhang, Xiangyu and Ren, Shaoqing and Sun, Jian},
  booktitle={Proceedings of the IEEE Conference on Computer Vision and Pattern Recognition (CVPR)},
  pages={770--778},
  year={2016}
}
`
    }
  },

  ieee_letters: {
    id: "ieee_letters",
    name: "IEEE Letters / Short Paper Template",
    description: "Compact 4-page IEEE Communications / Sensors Letter format with high-density math and concise sectioning.",
    badge: "IEEE Letters",
    mainFile: "main.tex",
    files: {
      "main.tex": `% IEEE Letters Standard (4-Page Concise Format)
\\documentclass[journal,10pt]{IEEEtran}
\\usepackage{amsmath,amssymb}
\\usepackage{cite}
\\usepackage{booktabs}

\\begin{document}
\\title{Low-Complexity Channel Equalization for Non-Terrestrial IoT Telemetry}
\\author{Abdul~Halim, \\textit{Member, IEEE} and Research Collaborator}

\\maketitle

\\begin{abstract}
We propose a low-complexity channel equalizer tailored for low Earth orbit (LEO) satellite IoT links. By leveraging sparse Toeplitz matrix factorization, the proposed scheme achieves a 4.2x reduction in matrix inversion operations while preserving bit-error-rate performance.
\\end{abstract}

\\begin{IEEEkeywords}
Satellite IoT, Doppler shift, Toeplitz factorization, Equalization.
\\end{IEEEkeywords}

\\section{Introduction}
Non-terrestrial networks (NTN) present severe Doppler frequency shifts \\cite{he2016deep}. Efficient equalizer inversion is vital for battery-operated satellite sensors.

\\section{Proposed Method}
The received signal $y = H x + n$ is equalized via regularized inversion:
\\begin{equation}
    \\hat{x} = (H^H H + \\sigma^2 I)^{-1} H^H y
\\end{equation}
By partitioning $H$ into tridiagonal sub-blocks, complexity drops from $O(N^3)$ to $O(N \\log N)$.

\\section{Conclusion}
The proposed equalizer offers deterministic execution under sub-second satellite pass intervals.

\\bibliographystyle{IEEEtran}
\\bibliography{references}
\\end{document}
`,
      "references.bib": `@inproceedings{he2016deep,
  title={Deep residual learning for image recognition},
  author={He, Kaiming and Zhang, Xiangyu and Ren, Shaoqing and Sun, Jian},
  booktitle={CVPR},
  year={2016}
}
`
    }
  },

  blank: {
    id: "blank",
    name: "Minimal Clean Article",
    description: "Simple clean single-file article starter for quick writing and experiments.",
    badge: "Starter",
    mainFile: "main.tex",
    files: {
      "main.tex": `\\documentclass[11pt,a4paper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage{amsmath,amssymb}
\\usepackage{graphicx}
\\usepackage{hyperref}

\\title{A Simple Article in Latexleaf}
\\author{Abdul Halim}
\\date{\\today}

\\begin{document}

\\maketitle

\\begin{abstract}
This is a clean, minimal LaTeX document ready for immediate customization.
\\end{abstract}

\\section{Introduction}
Welcome to Latexleaf LaTeX Studio. You can write equations:
\\begin{equation}
    E = mc^2
\\end{equation}

\\section{Conclusion}
Happy LaTeX writing!

\\end{document}
`
    }
  }
};
