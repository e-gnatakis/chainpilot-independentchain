import { useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { scanSolidity } from './securityScanner';
import {
  ArrowDownRight,
  ArrowUpRight,
  Bot,
  Check,
  ChevronDown,
  CircleHelp,
  Code2,
  Copy,
  Database,
  FileCode2,
  LayoutDashboard,
  LockKeyhole,
  Menu,
  Network,
  Rocket,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wallet,
  X,
  Zap,
} from 'lucide-react';

type Section =
  | 'Overview'
  | 'Project Architect'
  | 'Multi-chain Builder'
  | 'Security & Verification'
  | 'Chain Intelligence'
  | 'Deployment & Operations'
  | 'Payments & Credits'
  | 'Local EVM Workbench';

const nav: { name: Section; icon: typeof LayoutDashboard; group: string }[] = [
  { name: 'Overview', icon: LayoutDashboard, group: 'WORKSPACE' },
  { name: 'Project Architect', icon: Bot, group: 'BUILD' },
  { name: 'Multi-chain Builder', icon: Code2, group: 'BUILD' },
  { name: 'Local EVM Workbench', icon: Terminal, group: 'BUILD' },
  { name: 'Security & Verification', icon: ShieldCheck, group: 'VERIFY' },
  { name: 'Chain Intelligence', icon: Network, group: 'INTELLIGENCE' },
  { name: 'Deployment & Operations', icon: Rocket, group: 'SHIP' },
  { name: 'Payments & Credits', icon: Wallet, group: 'WORKSPACE' }
];
const evmTargets = [
  { name: 'Base Sepolia', chainId: 84532, rpcEnv: 'BASE_SEPOLIA_RPC_URL' },
  { name: 'Ethereum Sepolia', chainId: 11155111, rpcEnv: 'ETHEREUM_SEPOLIA_RPC_URL' },
  { name: 'Arbitrum Sepolia', chainId: 421614, rpcEnv: 'ARBITRUM_SEPOLIA_RPC_URL' },
  { name: 'Optimism Sepolia', chainId: 11155420, rpcEnv: 'OPTIMISM_SEPOLIA_RPC_URL' },
  { name: 'BNB Smart Chain Testnet', chainId: 97, rpcEnv: 'BNB_TESTNET_RPC_URL' },
  { name: 'Polygon Amoy', chainId: 80002, rpcEnv: 'POLYGON_AMOY_RPC_URL' },
  { name: 'Local EVM (Anvil)', chainId: 31337, rpcEnv: 'LOCAL_EVM_RPC_URL' },
];

const contractCode = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Educational ERC-20 + staking benchmark starter.
/// @dev Not audited. Do not deploy with real funds.
contract BenchmarkToken {
    string public constant name = "Benchmark Token";
    string public constant symbol = "BMT";
    uint8 public constant decimals = 18;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    constructor(uint256 initialSupply) {
        totalSupply = initialSupply;
        balanceOf[msg.sender] = initialSupply;
        emit Transfer(address(0), msg.sender, initialSupply);
    }

    function approve(address spender, uint256 value) external returns (bool) {
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }

    function transfer(address to, uint256 value) external returns (bool) {
        _transfer(msg.sender, to, value);
        return true;
    }

    function transferFrom(address from, address to, uint256 value) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        require(allowed >= value, "allowance");
        if (allowed != type(uint256).max) allowance[from][msg.sender] = allowed - value;
        _transfer(from, to, value);
        return true;
    }

    function _transfer(address from, address to, uint256 value) internal {
        require(to != address(0), "zero recipient");
        require(balanceOf[from] >= value, "balance");
        balanceOf[from] -= value;
        balanceOf[to] += value;
        emit Transfer(from, to, value);
    }
}

contract StakingBenchmark {
    BenchmarkToken public immutable token;
    uint256 public totalStaked;
    mapping(address => uint256) public stakedBalance;

    event Staked(address indexed account, uint256 amount);
    event Withdrawn(address indexed account, uint256 amount);

    constructor(BenchmarkToken token_) { token = token_; }

    function stake(uint256 amount) external {
        require(amount > 0, "zero amount");
        uint256 beforeBalance = token.balanceOf(address(this));
        require(token.transferFrom(msg.sender, address(this), amount), "transfer failed");
        require(token.balanceOf(address(this)) - beforeBalance == amount, "unsupported token");
        stakedBalance[msg.sender] += amount;
        totalStaked += amount;
        emit Staked(msg.sender, amount);
    }

    function withdraw(uint256 amount) external {
        require(amount > 0 && stakedBalance[msg.sender] >= amount, "invalid amount");
        stakedBalance[msg.sender] -= amount;
        totalStaked -= amount;
        require(token.transfer(msg.sender, amount), "transfer failed");
        emit Withdrawn(msg.sender, amount);
    }
}`;

function Metric({
  label,
  value,
  delta,
  positive = true,
}: {
  label: string;
  value: string;
  delta: string;
  positive?: boolean;
}) {
  return (
    <div className="metric-card">
      <div className="metric-label">{label}</div>
      <div className="metric-value">{value}</div>
      <div
        className={positive ? 'metric-delta positive' : 'metric-delta negative'}
      >
        {positive ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}{' '}
        {delta}
      </div>
    </div>
  );
}

function App() {
  const [active, setActive] = useState<Section>('Overview');
  const [mobileNav, setMobileNav] = useState(false);
  const [projectIdea, setProjectIdea] = useState(
    'A non-custodial staking dApp with transparent rewards and on-chain accounting'
  );
  const [targetChain, setTargetChain] = useState('Base Sepolia');
  const [builderNetwork, setBuilderNetwork] = useState('Base Sepolia');
  const [experience, setExperience] = useState('Intermediate');
  const [architecture, setArchitecture] = useState('');
  const [architectureMode, setArchitectureMode] = useState('');
  const [architectBusy, setArchitectBusy] = useState(false);
  const [architectError, setArchitectError] = useState('');
  const [copied, setCopied] = useState(false);
  const [checks, setChecks] = useState([true, true, false, false]);
  const [creditBalance, setCreditBalance] = useState(250);
  const [creditSpent, setCreditSpent] = useState(0);
  const [paymentEvents, setPaymentEvents] = useState([{ id: 'CP-0001', label: 'Demo account funded', amount: 250, status: 'SIMULATED', time: 'Initial setup' }]);
  const [paymentNotice, setPaymentNotice] = useState('Simulation only. No wallet is connected and no funds move.');
  const [selectedPackage, setSelectedPackage] = useState(100);
  const [creditAccountId, setCreditAccountId] = useState('');
  const [creditLoading, setCreditLoading] = useState(true);
  const [creditError, setCreditError] = useState('');
  const [copiedCommand, setCopiedCommand] = useState('');
  const [securitySource, setSecuritySource] = useState(contractCode);
  const [securityFindings, setSecurityFindings] = useState<ReturnType<typeof scanSolidity> | null>(null);
  const [chainData, setChainData] = useState<any>(null);
  const [chainLoading, setChainLoading] = useState(false);
  const [chainError, setChainError] = useState('');

  useEffect(() => {
    let accountId = window.localStorage.getItem('chainpilot-sandbox-account');
    if (!accountId) {
      accountId = window.crypto.randomUUID();
      window.localStorage.setItem('chainpilot-sandbox-account', accountId);
    }
    setCreditAccountId(accountId);
    api.get('/api/credits/' + accountId)
      .then(response => {
        setCreditBalance(response.data.balance);
        setCreditSpent(response.data.spent);
        setPaymentEvents(response.data.events || []);
        setCreditError('');
      })
      .catch(() => setCreditError('Could not load the saved sandbox ledger. Refresh to retry.'))
      .finally(() => setCreditLoading(false));
  }, []);

  useEffect(() => {
    if (active !== 'Chain Intelligence') return;
    let current = true;
    setChainLoading(true);
    fetch('/api/chain-status')
      .then(async response => {
        const data = await response.json();
        if (!response.ok || !Array.isArray(data.networks)) throw new Error(data.error || 'Network monitor unavailable');
        if (current) { setChainData(data); setChainError(''); }
      })
      .catch(error => { if (current) setChainError(error instanceof Error ? error.message : 'Network monitor unavailable'); })
      .finally(() => { if (current) setChainLoading(false); });
    return () => { current = false; };
  }, [active]);

  async function submitCreditAction(action: 'purchase' | 'consume' | 'reset', amount: number, label: string) {
    if (!creditAccountId) return;
    setCreditError('');
    try {
      const response = await api.post('/api/credits/' + creditAccountId, {
        action,
        amount,
        label,
        requestId: window.crypto.randomUUID(),
      });
      setCreditBalance(response.data.balance);
      setCreditSpent(response.data.spent);
      setPaymentEvents(response.data.events || []);
      setPaymentNotice(action === 'purchase'
        ? amount + ' demo credits added. No payment was processed.'
        : action === 'consume'
          ? amount + ' demo credits consumed.'
          : 'Sandbox ledger reset.');
    } catch (err) {
      setCreditError(err instanceof Error ? err.message : 'Ledger update failed. Please retry.');
    }
  }

  const groupedNav = useMemo(
    () =>
      ['WORKSPACE', 'BUILD', 'VERIFY', 'INTELLIGENCE', 'SHIP'].map(group => ({
        group,
        items: nav.filter(item => item.group === group),
      })),
    []
  );

  async function generateArchitecture(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (projectIdea.trim().length < 12) {
      setArchitectError(
        'Add a little more detail so the architect can produce a useful plan.'
      );
      return;
    }
    setArchitectBusy(true);
    setArchitectError('');
    setArchitecture('');
    setArchitectureMode('');
    try {
      const response = await api.post('/api/architect', {
        idea: projectIdea,
        chain: targetChain,
        experience,
      });
      setArchitectureMode(response.data.mode || 'unknown');
      setArchitecture(
        response.data.result ||
          'No architecture was returned. Please try again.'
      );
    } catch (error) {
      setArchitectError(
        error instanceof Error
          ? error.message
          : 'The architecture service is temporarily unavailable.'
      );
    } finally {
      setArchitectBusy(false);
    }
  }

  async function copyContract() {
    try {
      await navigator.clipboard.writeText(securitySource);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  function downloadTextFile(filename: string, content: string) {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function copyWorkbenchText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedCommand(key);
      window.setTimeout(() => setCopiedCommand(''), 1800);
    } catch {
      setCopiedCommand('');
    }
  }

  function runSecurityScan() { setSecurityFindings(scanSolidity(securitySource)); }

  function toggleCheck(index: number) {
    setChecks(current =>
      current.map((value, i) => (i === index ? !value : value))
    );
  }

  function openSection(name: Section) {
    setActive(name);
    setMobileNav(false);
  }

  const title = active === 'Overview' ? 'Engineering workspace' : active;
  const selectedBuilderNetwork = evmTargets.find(network => network.name === builderNetwork) || evmTargets[0];

  return (
    <div className="app-shell">
      <aside className={mobileNav ? 'sidebar mobile-open' : 'sidebar'}>
        <div className="brand">
          <div className="brand-mark">
            <Network size={21} />
          </div>
          <div>
            <div className="brand-name">CHAINPILOT</div>
            <div className="brand-sub">WEB3 ENGINEERING STUDIO</div>
          </div>
          <button
            className="mobile-close icon-button"
            onClick={() => setMobileNav(false)}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>
        <div className="workspace-switch">
          <div className="workspace-avatar">IC</div>
          <div className="workspace-copy">
            <strong>My workspace</strong>
            <span>Personal environment</span>
          </div>
          <ChevronDown size={15} />
        </div>
        <nav className="main-nav">
          {groupedNav.map(group => (
            <div className="nav-group" key={group.group}>
              <div className="nav-label">{group.group}</div>
              {group.items.map(item => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.name}
                    className={
                      active === item.name ? 'nav-item active' : 'nav-item'
                    }
                    onClick={() => openSection(item.name)}
                  >
                    <Icon size={17} />
                    <span>{item.name}</span>
                    {item.name === 'Security & Verification' && (
                      <span className="nav-dot" />
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="credits-card">
            <div className="credits-top">
              <Zap size={15} />
              <span>Engineering workspace</span>
              <span className="credits-tag">BETA</span>
            </div>
            <strong>Build with evidence</strong>
            <p>
              Offline scaffolds and read-only chain checks are available. AI planning depends on provider configuration.
            </p>
          </div>
          <button
            className="nav-item help-link"
            onClick={() => openSection('Project Architect')}
          >
            <CircleHelp size={17} /> Help & getting started
          </button>
          <div className="profile-row">
            <div className="profile-avatar">U</div>
            <div>
              <strong>Workspace owner</strong>
              <span>Builder access</span>
            </div>
            <ChevronDown size={15} />
          </div>
        </div>
      </aside>

      {mobileNav && (
        <button
          className="mobile-scrim"
          onClick={() => setMobileNav(false)}
          aria-label="Close menu"
        />
      )}
      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button menu-trigger"
              onClick={() => setMobileNav(true)}
              aria-label="Open navigation"
            >
              <Menu size={20} />
            </button>
            <div className="breadcrumb">
              Workspace <span>/</span> <strong>{active}</strong>
            </div>
          </div>
          <div className="topbar-right">
            <div className="environment-pill">
              <span className="status-dot" /> Prototype environment
            </div>
            <button className="avatar-button" aria-label="User menu">
              U
            </button>
          </div>
        </header>

        <div className="page-content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                <span className="eyebrow-line" /> MULTI-CHAIN DEVELOPMENT
                PLATFORM
              </div>
              <h1>{title}</h1>
              <p className="page-description">
                {active === 'Overview'
                  ? 'Design, build, verify and ship Web3 products with engineering evidence at every step.'
                  : sectionDescription(active)}
              </p>
            </div>
            <div className="heading-actions">
              <span className="build-version">EARLY ACCESS · v0.1</span>
              <button
                className="primary-button small"
                onClick={() => openSection('Project Architect')}
              >
                <Sparkles size={15} /> New project
              </button>
            </div>
          </div>

          {active === 'Overview' && (
            <div className="content-stack">
              <div className="welcome-banner">
                <div className="welcome-copy">
                  <div className="banner-kicker">
                    <Sparkles size={14} /> YOUR BUILD WORKSPACE
                  </div>
                  <h2>
                    From idea to verified
                    <br />
                    <span>on-chain software.</span>
                  </h2>
                  <p>
                    One connected workflow for architecture, implementation,
                    security analysis and deployment readiness.
                  </p>
                  <button
                    className="banner-button"
                    onClick={() => openSection('Project Architect')}
                  >
                    Start with an idea <span>→</span>
                  </button>
                </div>
                <div className="banner-visual">
                  <div className="orbit orbit-one" />
                  <div className="orbit orbit-two" />
                  <div className="orbit-core">
                    <Network size={34} />
                  </div>
                  <div className="orbit-node node-a">
                    <Code2 size={17} />
                  </div>
                  <div className="orbit-node node-b">
                    <ShieldCheck size={17} />
                  </div>
                  <div className="orbit-node node-c">
                    <Database size={17} />
                  </div>
                  <div className="orbit-node node-d">
                    <Rocket size={17} />
                  </div>
                </div>
                <div className="banner-index">
                  01 <span>/ 05</span>
                </div>
              </div>
              <div className="section-head">
                <div>
                  <h3>Workspace signals</h3>
                  <p>
                    Illustrative prototype indicators · not live network
                    measurements
                  </p>
                </div>
                <span className="data-label">
                  <span className="status-dot amber" /> SAMPLE DATA
                </span>
              </div>
              <div className="metrics-grid">
                <Metric
                  label="Supported workflows"
                  value="05"
                  delta="Connected modules"
                />
                <Metric                  label="Target environments"
                  value="EVM"
                  delta="Local + testnet first"
                />
                <Metric
                  label="Verification gates"
                  value="04"
                  delta="Evidence-led checks"
                />
                <Metric
                  label="Production actions"
                  value="0"
                  delta="No mainnet actions enabled"
                  positive={false}
                />
              </div>
              <div className="section-head">
                <div>
                  <h3>Five connected workbenches</h3>
                  <p>
                    Move through the engineering lifecycle without losing
                    context.
                  </p>
                </div>
              </div>
              <div className="workbench-grid">
                <Workbench
                  icon={Bot}
                  number="01"
                  title="Project Architect"
                  text="Turn a product idea into a technical plan, system boundaries and milestones."
                  action={() => openSection('Project Architect')}
                  tag="AI ASSISTED"
                />
                <Workbench
                  icon={Code2}
                  number="02"
                  title="Multi-chain Builder"
                  text="Start from reusable contract patterns and chain-aware implementation scaffolds."
                  action={() => openSection('Multi-chain Builder')}
                  tag="EVM FIRST"
                />
                <Workbench
                  icon={ShieldCheck}
                  number="03"
                  title="Security & Verification"
                  text="Review trust boundaries, attack surfaces, tests and evidence before release."
                  action={() => openSection('Security & Verification')}
                  tag="QUALITY GATES"
                />
                <Workbench
                  icon={Network}
                  number="04"
                  title="Chain Intelligence"
                  text="Compare network activity and protocol fundamentals with transparent provenance."
                  action={() => openSection('Chain Intelligence')}
                  tag="DATA LAYER"
                />
                <Workbench
                  icon={Rocket}
                  number="05"
                  title="Deployment & Operations"
                  text="Prepare reproducible releases, environment checks and operational runbooks."
                  action={() => openSection('Deployment & Operations')}
                  tag="TESTNET ONLY"
                />
              </div>
              <div className="bottom-grid">
                <div className="panel">
                  <div className="panel-heading">
                    <div>
                      <h3>Current engineering track</h3>
                      <p>Initial EVM prototype</p>
                    </div>
                    <span className="status-chip in-progress">IN PROGRESS</span>
                  </div>
                  <div className="track-row">
                    <div className="track-icon">
                      <FileCode2 size={18} />
                    </div>
                    <div className="track-copy">
                      <strong>ERC-20 + staking benchmark</strong>
                      <span>
                        Reference implementation · local testing before testnet
                      </span>
                    </div>
                    <button
                      className="text-button"
                      onClick={() => openSection('Multi-chain Builder')}
                    >
                      Open <span>→</span>
                    </button>
                  </div>
                  <div className="progress-track">
                    <span style={{ width: '34%' }} />
                  </div>
                  <div className="progress-caption">
                    <span>Prototype scope defined</span>
                    <span>34%</span>
                  </div>
                </div>
                <div className="panel principle-panel">
                  <div className="principle-icon">
                    <ShieldCheck size={20} />
                  </div>
                  <h3>Evidence over claims</h3>
                  <p>
                    Metrics, security findings and deployment status must show
                    their source, method and confidence. Unverified results stay
                    visibly labelled.
                  </p>
                  <span className="principle-foot">CORE PRODUCT PRINCIPLE</span>
                </div>
              </div>
            </div>
          )}

          {active === 'Project Architect' && (
            <div className="two-column-layout">
              <div className="panel form-panel">
                <div className="panel-heading">
                  <div>
                    <h3>Describe your product</h3>
                    <p>
                      The AI architect will return a structured engineering
                      starting point.
                    </p>
                  </div>
                  <span className="ai-pill">
                    <Sparkles size={13} /> {architectureMode === 'ai' ? 'AI GENERATED' : architectureMode === 'offline-template' ? 'OFFLINE TEMPLATE' : 'ARCHITECT'}
                  </span>
                </div>
                <form
                  onSubmit={generateArchitecture}
                  className="architect-form"
                >
                  <label>What are you building?</label>
                  <textarea
                    value={projectIdea}
                    onChange={e => setProjectIdea(e.target.value)}
                    rows={5}
                    placeholder="Describe the problem, users and core functionality..."
                  />
                  <div className="form-row">
                    <div>
                      <label>Target environment</label>
                      <select
                        value={targetChain}
                        onChange={e => setTargetChain(e.target.value)}
                      >
                        <option>Base Sepolia</option>
                        <option>Ethereum Sepolia</option>
                        <option>Arbitrum Sepolia</option>
                        <option>Optimism Sepolia</option>
                        <option>BNB Smart Chain Testnet</option>
                        <option>Solana Devnet</option>
                        <option>Local EVM (Anvil)</option>
                        <option>Polygon Amoy</option>
                      </select>
                    </div>
                    <div>
                      <label>Experience level</label>
                      <select
                        value={experience}
                        onChange={e => setExperience(e.target.value)}
                      >
                        <option>Beginner</option>
                        <option>Intermediate</option>
                        <option>Advanced</option>
                      </select>
                    </div>
                  </div>
                  <div className="form-note">
                    <LockKeyhole size={14} /> No wallet connection or
                    transaction signing is requested.
                  </div>
                  {architectError && (
                    <div className="error-message">{architectError}</div>
                  )}
                  <button
                    className="primary-button full-width"
                    disabled={architectBusy}
                  >
                    {architectBusy ? (
                      <>
                        <span className="spinner" /> Designing architecture...
                      </>
                    ) : (
                      <>
                        <Sparkles size={16} /> Generate engineering plan
                      </>
                    )}
                  </button>
                </form>
              </div>
              <div className="panel output-panel">
                <div className="panel-heading">
                  <div>
                    <h3>Architecture output</h3>
                    <p>Scope · components · risks · milestones</p>
                  </div>
                  <span className="output-state">
                    {architecture ? 'GENERATED' : 'AWAITING INPUT'}
                  </span>
                </div>
                {architecture ? (
                  <div className="architecture-result">{architecture}</div>
                ) : (
                  <div className="empty-output">
                    <div className="empty-orbit">
                      <Bot size={27} />
                    </div>
                    <h4>Your plan will appear here</h4>
                    <p>
                      You'll receive a proposed system architecture, contract
                      boundaries, security considerations, test strategy and
                      staged delivery plan.
                    </p>
                    <div className="output-checks">
                      <span>
                        <Check size={14} /> Explicit assumptions
                      </span>
                      <span>
                        <Check size={14} /> Risks and trade-offs
                      </span>
                      <span>
                        <Check size={14} /> Testable milestones
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {active === 'Multi-chain Builder' && (
            <div className="content-stack">
              <div className="builder-callout">
                <div className="builder-callout-icon">
                  <Code2 size={22} />
                </div>
                <div>
                  <strong>First reference build: ERC-20 + staking</strong>
                  <p>
                    A deliberately small benchmark for transfer accounting,
                    allowance handling, stake custody and withdrawal invariants.
                    This is educational starter code, not an audited production
                    contract.
                  </p>
                </div>
                <span className="status-chip in-progress">EVM PROTOTYPE</span>
              </div>
              <div className="builder-grid">
                <div className="panel code-panel">
                  <div className="code-toolbar">
                    <div>
                      <span className="file-dot" />
                      <strong>BenchmarkToken.sol</strong>
                      <span className="code-muted">+ StakingBenchmark</span>
                    </div>
                    <div className="code-actions">
                      <button className="secondary-button" onClick={copyContract}>
                        <Copy size={14} />
                        {copied ? 'Copied' : 'Copy'}
                      </button>
                      <button className="secondary-button" onClick={() => downloadTextFile('BenchmarkToken.sol', securitySource)}>
                        Download .sol
                      </button>
                      <button className="secondary-button" onClick={() => { setSecurityFindings(scanSolidity(securitySource)); openSection('Security & Verification'); }}>
                        Run pattern checks
                      </button>
                    </div>
                  </div>
                  <textarea
                    className="contract-editor"
                    value={securitySource}
                    onChange={e => setSecuritySource(e.target.value)}
                    spellCheck={false}
                    aria-label="Editable Solidity contract source"
                  />
                  <div className="code-footer">
                    <span>
                      <span className="status-dot amber" /> EDITABLE STARTER · NOT
                      AUDITED
                    </span>
                    <span>Solidity 0.8.24 · {securitySource.length.toLocaleString()} characters</span>
                  </div>
                </div>
                <div className="panel">
                  <div className="panel-heading">
                    <div>
                      <h3>Build configuration</h3>
                      <p>Initial benchmark parameters</p>
                    </div>
                  </div>
                  <div className="config-list">
                    <label className="network-select-row">
                      <span>Target EVM network</span>
                      <select value={builderNetwork} onChange={event => setBuilderNetwork(event.target.value)}>
                        {evmTargets.map(network => <option key={network.name} value={network.name}>{network.name}</option>)}
                      </select>
                    </label>
                    <Config label="Execution environment" value={builderNetwork === 'Local EVM (Anvil)' ? 'Local EVM' : 'EVM testnet'} />
                    <Config label="Chain ID" value={String(selectedBuilderNetwork.chainId)} />
                    <Config label="RPC environment variable" value={selectedBuilderNetwork.rpcEnv} />
                    <Config label="Contract standard" value="ERC-20 compatible" />
                    <Config label="Compiler target" value="Solidity 0.8.24" />
                    <Config label="Deployment permission" value="Disabled by default" />
                  </div>
                  <div className="network-preflight">
                    <div className="network-preflight-head">
                      <span>RPC PREFLIGHT</span>
                      <button className="secondary-button" onClick={() => copyWorkbenchText('builder-rpc', 'cast chain-id --rpc-url "$RPC_URL"')}>
                        <Copy size={13} /> {copiedCommand === 'builder-rpc' ? 'Copied' : 'Copy check'}
                      </button>
                    </div>
                    <code>cast chain-id --rpc-url "$RPC_URL"</code>
                    <p>Expected chain ID: <strong>{selectedBuilderNetwork.chainId}</strong>. Set RPC_URL locally and confirm the result before using any deployment tooling.</p>
                  </div>
                  <div className="notice-box">
                    <ShieldCheck size={17} />
                    <p>
                      <strong>Safety boundary</strong>
                      <br />
                      This editor targets EVM networks only. Solana is monitored separately and needs a Rust/Anchor program workflow, not Solidity. No mainnet deployment, private-key handling or wallet transaction is enabled in this prototype.
                    </p>
                  </div>
                  <button
                    className="secondary-button full-width"
                    onClick={() => openSection('Security & Verification')}
                  >
                    Continue to verification <span>→</span>
                  </button>
                </div>
              </div>
              <div className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>Next implementation gates</h3>
                    <p>These checks must pass before testnet deployment.</p>
                  </div>
                </div>
                <div className="gate-grid">
                  <Gate
                    title="Unit tests"
                    text="ERC-20 transfers, approvals, staking and withdrawals."
                  />
                  <Gate
                    title="Invariant tests"
                    text="Total staked equals the sum of user stake balances."
                  />
                  <Gate
                    title="Fuzz testing"
                    text="Boundary values, repeated deposits and withdrawal sequences."
                  />
                  <Gate
                    title="Static analysis"
                    text="Compiler warnings, Slither findings and dependency review."
                  />
                </div>
              </div>
            </div>
          )}

          {active === 'Local EVM Workbench' && (
            <div className="content-stack">
              <div className="data-warning">
                <ShieldCheck size={18} />
                <div>
                  <strong>Local execution only · no transactions from this app</strong>
                  <p>ChainPilot provides reproducible commands and starter tests. Run them in your own terminal with Foundry. This page does not compile Solidity, run Anvil, connect to an RPC, or sign transactions.</p>
                </div>
              </div>

              <div className="metrics-grid">
                <Metric label="Execution target" value="ANVIL" delta="Local EVM" />
                <Metric label="Test strategy" value="3 LAYERS" delta="Unit · fuzz · invariant" />
                <Metric label="Fork mode" value="OPTIONAL" delta="Read-only simulation" />
                <Metric label="Wallet signing" value="OFF" delta="No private keys requested" positive={false} />
              </div>

              <div className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>1. Install and initialise Foundry</h3>
                    <p>Run on your development machine. Use a fresh project directory.</p>
                  </div>
                  <span className="output-state">SETUP</span>
                </div>
                <div className="workbench-command">
                  <div className="command-top"><span>Terminal · Foundry installation</span><button className="secondary-button" onClick={() => copyWorkbenchText('install', 'curl -L https://foundry.paradigm.xyz | bash\nfoundryup\nforge init chainpilot-lab\ncd chainpilot-lab\nforge install OpenZeppelin/openzeppelin-contracts') }><Copy size={13} />{copiedCommand === 'install' ? 'Copied' : 'Copy commands'}</button></div>
                  <pre><code>{'curl -L https://foundry.paradigm.xyz | bash\nfoundryup\nforge init chainpilot-lab\ncd chainpilot-lab\nforge install OpenZeppelin/openzeppelin-contracts'}</code></pre>
                </div>
                <p className="payment-notice">Review installer output and dependency versions. Pin dependencies and commit the generated lockfile before relying on reproducibility.</p>
              </div>

              <div className="two-column-layout">
                <div className="panel">
                  <div className="panel-heading">
                    <div><h3>2. Run the local chain</h3><p>Anvil creates a disposable local EVM with test accounts and test ETH.</p></div>
                    <span className="output-state">LOCAL ONLY</span>
                  </div>
                  <div className="workbench-command">
                    <div className="command-top"><span>Terminal · local node</span><button className="secondary-button" onClick={() => copyWorkbenchText('anvil', 'anvil --chain-id 31337') }><Copy size={13} />{copiedCommand === 'anvil' ? 'Copied' : 'Copy'}</button></div>
                    <pre><code>anvil --chain-id 31337</code></pre>
                  </div>
                  <p className="payment-notice">Keep this terminal open. The default Anvil accounts and keys are public test fixtures. Never fund them or reuse them on a public network.</p>
                </div>
                <div className="panel">
                  <div className="panel-heading">
                    <div><h3>3. Compile and test</h3><p>Run tests against the local toolchain.</p></div>
                    <span className="output-state">NO DEPLOY</span>
                  </div>
                  <div className="workbench-command">
                    <div className="command-top"><span>Terminal · project directory</span><button className="secondary-button" onClick={() => copyWorkbenchText('tests', 'forge fmt --check\nforge build\nforge test -vvv\nforge test --match-test testFuzz') }><Copy size={13} />{copiedCommand === 'tests' ? 'Copied' : 'Copy'}</button></div>
                    <pre><code>{'forge fmt --check\nforge build\nforge test -vvv\nforge test --match-test testFuzz'}</code></pre>
                  </div>
                  <p className="payment-notice">A successful build proves compilation, not correctness or security. Preserve test output and compiler settings as evidence.</p>
                </div>
              </div>

              <div className="panel">
                <div className="panel-heading">
                  <div><h3>4. Minimal Foundry test template</h3><p>Place in test/BenchmarkToken.t.sol after adding your contract source.</p></div>
                  <button className="secondary-button" onClick={() => copyWorkbenchText('testsource', ' // SPDX-License-Identifier: MIT\npragma solidity ^0.8.24;\n\nimport {Test} from "forge-std/Test.sol";\nimport {BenchmarkToken} from "../src/BenchmarkToken.sol";\n\ncontract BenchmarkTokenTest is Test {\n    BenchmarkToken token;\n    address alice = makeAddr("alice");\n\n    function setUp() public {\n        token = new BenchmarkToken(1_000_000 ether);\n    }\n\n    function testTransferMovesExactBalance() public {\n        token.transfer(alice, 100 ether);\n        assertEq(token.balanceOf(alice), 100 ether);\n    }\n\n    function testFuzzTransfer(uint96 rawAmount) public {\n        uint256 amount = bound(uint256(rawAmount), 0, token.balanceOf(address(this)));\n        token.transfer(alice, amount);\n        assertEq(token.balanceOf(alice), amount);\n    }\n}') }><Copy size={13} />{copiedCommand === 'testsource' ? 'Copied' : 'Copy test source'}</button>
                </div>
                <pre className="workbench-source"><code>{'// SPDX-License-Identifier: MIT\npragma solidity ^0.8.24;\n\nimport {Test} from "forge-std/Test.sol";\nimport {BenchmarkToken} from "../src/BenchmarkToken.sol";\n\ncontract BenchmarkTokenTest is Test {\n    BenchmarkToken token;\n    address alice = makeAddr("alice");\n\n    function setUp() public {\n        token = new BenchmarkToken(1_000_000 ether);\n    }\n\n    function testTransferMovesExactBalance() public {\n        token.transfer(alice, 100 ether);\n        assertEq(token.balanceOf(alice), 100 ether);\n    }\n\n    function testFuzzTransfer(uint96 rawAmount) public {\n        uint256 amount = bound(uint256(rawAmount), 0, token.balanceOf(address(this)));\n        token.transfer(alice, amount);\n        assertEq(token.balanceOf(alice), amount);\n    }\n}'}</code></pre>
                <div className="notice-box"><ShieldCheck size={17} /><p><strong>Template limitation</strong><br />This sample assumes the constructor and token API match the starter contract. Adapt imports and assertions to the actual code. It is a starting point, not a complete ERC-20 conformance suite.</p></div>
              </div>

              <div className="panel">
                <div className="panel-heading">
                  <div><h3>5. Optional mainnet-fork rehearsal</h3><p>Fork state for integration tests without sending mainnet transactions.</p></div>
                  <span className="status-chip in-progress">RPC REQUIRED</span>
                </div>
                <div className="workbench-command">
                  <div className="command-top"><span>Terminal · shell environment</span><button className="secondary-button" onClick={() => copyWorkbenchText('fork', 'export RPC_URL="YOUR_ARCHIVE_OR_FULL_NODE_RPC_URL"\nanvil --fork-url "$RPC_URL" --chain-id 31337\n# In a second terminal, run your tests against the forked local node.') }><Copy size={13} />{copiedCommand === 'fork' ? 'Copied' : 'Copy commands'}</button></div>
                  <pre><code>{'export RPC_URL="YOUR_ARCHIVE_OR_FULL_NODE_RPC_URL"\nanvil --fork-url "$RPC_URL" --chain-id 31337\n# In a second terminal, run your tests against the forked local node.'}</code></pre>
                </div>
                <p className="payment-notice">Use a read-only RPC credential stored in your local environment, never in frontend code or a public repository. Fork tests simulate state at a selected block; they do not prove live-chain execution, oracle freshness, bridge finality or future liquidity.</p>
              </div>

              <div className="two-column-layout">
                <div className="panel">
                  <div className="panel-heading"><div><h3>Reuse existing protocols safely</h3><p>Prefer composition over rebuilding complex primitives.</p></div></div>
                  <div className="release-steps">
                    <ReleaseStep n="01" title="OpenZeppelin Contracts" text="Use established ERC standards and access-control building blocks; pin the exact release and inspect the code." state="REVIEW" />
                    <ReleaseStep n="02" title="Uniswap deployments" text="For swap integration, use official deployment addresses and interfaces for the exact chain; test slippage, approvals and failure paths." state="VERIFY" />
                    <ReleaseStep n="03" title="Chainlink services" text="For oracle or CCIP use, verify supported network/deployment configuration and test with the official local tooling." state="VERIFY" />
                    <ReleaseStep n="04" title="Safe multisig" text="Use a multisig for privileged administration where appropriate; model signer thresholds and recovery." state="DESIGN" />
                  </div>
                </div>
                <div className="panel">
                  <div className="panel-heading"><div><h3>Evidence gates</h3><p>Record results only after running the corresponding command.</p></div></div>
                  <div className="gate-grid">
                    <Gate title="Build reproducibility" text="Pinned compiler, dependency versions and clean build." />
                    <Gate title="Unit and fuzz tests" text="Boundary cases, authorization and state transitions." />
                    <Gate title="Invariant tests" text="Accounting identities hold across randomized call sequences." />
                    <Gate title="Fork integration" text="Protocol interactions and revert paths checked at a recorded block." />
                  </div>
                </div>
              </div>

              <div className="notice-box warning"><LockKeyhole size={17} /><p><strong>Before any testnet deployment</strong><br />Run the suite independently, review all findings, use a dedicated low-value test wallet, verify deployed addresses against official sources, and document compiler/dependency versions. This workbench does not perform those checks for you.</p></div>
            </div>
          )}

          {active === 'Security & Verification' && (
            <div className="content-stack">
              <div className="security-summary">
                <div className="security-score">
                  <ShieldCheck size={28} />
                  <strong>Pre-audit</strong>
                  <span>NO AUDIT CLAIM</span>
                </div>
                <div>
                  <h3>Verification workspace</h3>
                  <p>
                    Track evidence required to move a contract from a prototype
                    into a controlled testnet release. Nothing here represents a
                    completed security audit.
                  </p>
                </div>
              </div>
              <div className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>ERC-20 staking benchmark checklist</h3>
                    <p>
                      Mark a gate only after the corresponding evidence exists.
                    </p>
                  </div>
                  <span className="output-state">
                    {checks.filter(Boolean).length}/4 COMPLETE
                  </span>
                </div>
                <div className="verification-list">
                  {[
                    'Unit tests executed and results attached',
                    'Invariant and fuzz tests executed',
                    'Static analysis reviewed with findings triaged',
                    'Independent human review completed',
                  ].map((item, index) => (
                    <button
                      key={item}
                      className="verification-item"
                      onClick={() => toggleCheck(index)}
                    >
                      <span
                        className={
                          checks[index] ? 'check-box checked' : 'check-box'
                        }
                      >
                        {checks[index] && <Check size={13} />}
                      </span>
                      <span
                        className={
                          checks[index] ? 'check-text done' : 'check-text'
                        }
                      >
                        {item}
                      </span>                      <span
                        className={
                          checks[index]
                            ? 'verification-status done'
                            : 'verification-status'
                        }
                      >
                        {checks[index] ? 'RECORDED' : 'PENDING'}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="notice-box warning">
                  <CircleHelp size={17} />
                  <p>
                    <strong>Evidence reminder</strong>
                    <br />
                    These are manually tracked placeholders. Toggling a checkbox
                    does not execute a test or produce an audit result.
                  </p>
                </div>
              </div>
              <div className="gate-grid">
                <Gate
                  title="Access control"
                  text="Who can mint, pause, upgrade or withdraw?"
                />
                <Gate
                  title="Accounting invariants"
                  text="Token balances, liabilities and reward math must reconcile."
                />
                <Gate
                  title="External calls"
                  text="Check reentrancy, token behavior and failure handling."
                />
                <Gate
                  title="Economic attacks"
                  text="Model flash loans, reward manipulation and timing abuse."
                />
              </div>
              <div className="panel">
                <div className="panel-heading"><div><h3>Local Solidity pattern scanner</h3><p>Run transparent heuristic checks against a contract snippet. Code stays in this browser.</p></div><span className="output-state">EARLY BETA</span></div>
                <textarea value={securitySource} onChange={e => setSecuritySource(e.target.value)} rows={12} spellCheck={false} style={{width:'100%',fontFamily:'monospace',fontSize:12}} aria-label="Solidity source to scan" />
                <div className="panel-actions"><button className="primary-button" onClick={runSecurityScan}>Run static pattern checks</button><span className="muted">{securitySource.length.toLocaleString()} characters · local-only analysis</span></div>
                {securityFindings && <div className="scan-results"><div className="metric-grid compact"><Metric label="FINDINGS" value={String(securityFindings.length)} delta="Pattern matches only"/><Metric label="HIGH / CRITICAL" value={String(securityFindings.filter(f=>f.severity==='high'||f.severity==='critical').length)} delta="Requires manual triage"/></div>{securityFindings.length ? securityFindings.map((f,i)=><article className="result-card" key={f.ruleId+'-'+i}><div className="card-kicker">{f.ruleId} · LINE {f.line} <span className={f.severity==='critical'||f.severity==='high'?'status-warn':'status-good'}>{f.severity.toUpperCase()}</span></div><h4>{f.title}</h4><p>{f.description}</p><pre className="json">{f.evidence}</pre><p className="muted">Remediation: {f.remediation}</p></article>) : <p className="muted">No configured patterns matched. This is not evidence that the contract is secure.</p>}</div>}
                <div className="notice-box warning"><CircleHelp size={17}/><p><strong>Strict limitation</strong><br/>This is a small heuristic scanner, not Slither, Mythril, a formal verification engine or a professional audit. It can miss vulnerabilities and produce false positives. Never deploy based on this result alone.</p></div>
              </div>
            </div>
          )}

          {active === 'Chain Intelligence' && (
            <div className="content-stack">
              <div className="data-warning"><Database size={17}/><div><strong>Live public RPC observations</strong><span>Read-only block/slot and health checks. Provider endpoints are public and rate-limited; a successful RPC check is not a network SLA.</span></div><span className="data-label">LIVE RPC</span></div>
              {chainError && <div className="error-message">{chainError}</div>}
              <div className="metrics-grid">
                <Metric label="NETWORKS CHECKED" value={String(chainData?.networks?.length ?? '—')} delta="Ethereum · Arbitrum · Optimism · BNB · Base · Solana"/>
                <Metric label="HEALTHY RESPONSES" value={String(chainData?.networks?.filter((n:any)=>n.status==='healthy').length ?? '—')} delta="Successful health / block query"/>
                <Metric label="LAST CHECK" value={chainData?.checkedAt ? new Date(chainData.checkedAt).toLocaleTimeString() : '—'} delta={chainLoading?'Refreshing…':'Server timestamp'}/>
                <Metric label="DATA SOURCE" value="Public RPC" delta="No sponsor ranking"/>
              </div>
              <div className="panel">
                <div className="panel-heading"><div><h3>Multi-chain network monitor</h3><p>Current block height or slot and chain ID where applicable.</p></div><button className="secondary-button" onClick={()=>{setChainLoading(true);fetch('/api/chain-status').then(r=>r.json()).then(d=>{if(!d.networks)throw new Error(d.error||'RPC request failed');setChainData(d);setChainError('');}).catch(e=>setChainError(e.message)).finally(()=>setChainLoading(false));}}>{chainLoading?'Checking…':'Refresh networks'}</button></div>
                <div className="table-wrap"><table><thead><tr><th>NETWORK</th><th>STATUS</th><th>CHAIN ID</th><th>BLOCK / SLOT</th><th>CHECKED</th></tr></thead><tbody>{(chainData?.networks||[]).map((n:any)=><tr key={n.key}><td className="table-primary">{n.name}</td><td><span className={n.status==='healthy'?'status-good':'status-warn'}>{n.status}</span></td><td>{n.chainId??'—'}</td><td>{n.blockNumber??n.slot??'—'}</td><td>{n.checkedAt?new Date(n.checkedAt).toLocaleTimeString():'—'}</td></tr>)}</tbody></table></div>
                <div className="table-foot">Endpoints: PublicNode for EVM networks and Solana public mainnet RPC. Block heights are point-in-time observations, not TPS, decentralization or security metrics.</div>
              </div>
            </div>
          )}

          {active === 'Deployment & Operations' && (
            <div className="content-stack">
              <div className="ops-banner">
                <div className="ops-icon">
                  <Rocket size={24} />
                </div>
                <div>
                  <h3>Release control center</h3>
                  <p>
                    Prepare reproducible builds and controlled environments.
                    Deployment actions are not connected yet.
                  </p>
                </div>
                <span className="status-chip in-progress">PLANNING</span>
              </div>
              <div className="metrics-grid">
                <Metric
                  label="Active deployments"
                  value="00"
                  delta="No chain deployment connected"
                  positive={false}
                />
                <Metric
                  label="Production keys"
                  value="00"
                  delta="No secrets collected"
                />
                <Metric
                  label="Release channel"
                  value="LOCAL"
                  delta="Test-first workflow"
                />
                <Metric
                  label="Rollback plan"
                  value="REQUIRED"
                  delta="Before production release"
                  positive={false}
                />
              </div>
              <div className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>Release readiness</h3>
                    <p>Operational gates for the first EVM benchmark.</p>
                  </div>
                  <span className="output-state">0 LIVE RELEASES</span>
                </div>
                <div className="release-steps">
                  <ReleaseStep
                    n="01"
                    title="Reproducible build"
                    text="Pinned compiler, dependency lock and deterministic build output."
                    state="NEXT"
                  />
                  <ReleaseStep
                    n="02"
                    title="Local test suite"
                    text="Unit, fuzz and invariant tests passing on a local EVM."
                    state="PENDING"
                  />
                  <ReleaseStep
                    n="03"
                    title="Testnet rehearsal"
                    text="Deploy with a dedicated test wallet and verify source code."
                    state="PENDING"
                  />
                  <ReleaseStep
                    n="04"
                    title="Monitoring & rollback"
                    text="Events, alerts, incident procedure and recovery plan."
                    state="PENDING"
                  />
                </div>
              </div>
              <div className="notice-box">
                <LockKeyhole size={17} />
                <p>
                  <strong>Protected by design</strong>
                  <br />
                  Mainnet deployment and private-key entry are deliberately
                  unavailable until explicit authorization, security review and
                  deployment controls are implemented.
                </p>
              </div>
            </div>
          )}
          {active === 'Payments & Credits' && (
            <div className="content-stack">
              <div className="data-warning"><ShieldCheck size={18} /><div><strong>Persistent sandbox ledger — no real funds</strong><p>Entries are saved in this browser's local storage. This anonymous demo account is not authenticated, transferable or redeemable, and it does not connect a wallet, payment provider or blockchain.</p></div></div>
              <div className="metrics-grid">
                <Metric label="Available AI credits" value={creditBalance.toLocaleString()} delta="Demo credits" />
                <Metric label="Credits consumed" value={creditSpent.toLocaleString()} delta="Saved sandbox usage" />
                <Metric label="Ledger entries" value={String(paymentEvents.length)} delta="Simulated records" />
                <Metric label="On-chain settlement" value="OFF" delta="No network connected" positive={false} />
              </div>
              <div className="two-column-layout">
                <div className="panel">
                  <div className="panel-heading"><div><h3>Purchase AI credits</h3><p>Illustrative packages priced in a stable reference unit.</p></div><span className="status-chip in-progress">SANDBOX</span></div>
                  <div className="credit-packages">{[100, 500, 1200].map(amount => <button key={amount} className={selectedPackage === amount ? 'credit-package selected' : 'credit-package'} onClick={() => setSelectedPackage(amount)}><strong>{amount.toLocaleString()}</strong><span>credits</span><small>${(amount / 100).toFixed(2)} reference price</small></button>)}</div>
                  <button className="primary-button" disabled={creditLoading || !creditAccountId} onClick={() => submitCreditAction('purchase', selectedPackage, 'Credit package · ' + selectedPackage)}><Wallet size={16} /> Simulate purchase</button>
                  <p className="payment-notice">{paymentNotice}</p>
                </div>
                <div className="panel">
                  <div className="panel-heading"><div><h3>Consume AI credits</h3><p>Illustrative task costs for metering tests.</p></div></div>
                  {[{ label: 'Architecture generation', cost: 10 }, { label: 'Contract review simulation', cost: 25 }, { label: 'Test suite analysis', cost: 40 }].map(task => <div className="credit-usage-row" key={task.label}><div><strong>{task.label}</strong><span>{task.cost} credits · illustrative</span></div><button disabled={creditLoading || creditBalance < task.cost} onClick={() => submitCreditAction('consume', task.cost, task.label)}>Run test</button></div>)}
                  <button className="secondary-button" disabled={creditLoading} onClick={() => submitCreditAction('reset', 0, 'Sandbox reset')}>Reset sandbox</button>
                </div>
              </div>
              <div className="panel"><div className="panel-heading"><div><h3>Transaction ledger</h3><p>Recent backend-persisted sandbox entries; up to 50 are retained.</p></div><span className="output-state">SANDBOX DB</span></div><div className="payment-ledger">{creditLoading ? <p className="payment-notice">Loading saved sandbox ledger…</p> : null}{creditError ? <p className="payment-notice">{creditError}</p> : null}{paymentEvents.map(event => <div className="payment-ledger-row" key={event.id}><div><strong>{event.label}</strong><span>{event.id} · {event.time}</span></div><strong className={event.amount < 0 ? 'ledger-negative' : 'ledger-positive'}>{event.amount > 0 ? '+' : ''}{event.amount} credits</strong><span className="status-chip in-progress">{event.status}</span></div>)}</div></div>
              <div className="notice-box"><LockKeyhole size={17} /><p><strong>Production boundary</strong><br />This is still a non-authenticated sandbox. Before real credits: add verified user identity, server-side entitlements, durable idempotency receipts, payment-provider or on-chain settlement verification, refund and reversal handling, rate limits and abuse controls. Never trust a frontend wallet callback as proof of payment.</p></div>
            </div>
          )}
          <footer className="footer">
            <span>
              CHAINPILOT STUDIO <span className="footer-sep">·</span>{' '}
              ENGINEERING PREVIEW
            </span>
            <span>Built around verifiable evidence, not vanity metrics.</span>
          </footer>
        </div>
      </main>
    </div>
  );
}

function sectionDescription(section: Section) {
  const descriptions: Record<Section, string> = {
    Overview: 'Your connected engineering workspace.',
    'Project Architect':
      'Translate product intent into a system design that can be challenged, tested and built.',
    'Multi-chain Builder':
      'Create chain-aware implementations with reusable, reviewable contract foundations.',
    'Security & Verification':
      'Track the evidence required to establish correctness and reduce smart-contract risk.',
    'Chain Intelligence':
      'Compare networks and protocols using transparent definitions and reproducible observations.',
    'Deployment & Operations':
      'Prepare controlled releases with reproducible builds, monitoring and rollback discipline.',
    'Payments & Credits':
      'Test AI credit purchases, usage metering and transaction accounting before connecting real payment rails.',
    'Local EVM Workbench':
      'Run reproducible local EVM builds, unit and fuzz tests, and optional fork rehearsals using Foundry and Anvil.',
  };
  return descriptions[section];
}

function Workbench({
  icon: Icon,
  number,
  title,
  text,
  action,
  tag,
}: {
  icon: typeof Bot;
  number: string;
  title: string;
  text: string;
  action: () => void;
  tag: string;
}) {
  return (
    <button className="workbench-card" onClick={action}>
      <div className="workbench-top">
        <div className="workbench-icon">
          <Icon size={19} />
        </div>
        <span>{number}</span>
      </div>
      <h4>{title}</h4>
      <p>{text}</p>
      <div className="workbench-bottom">
        <span>{tag}</span>
        <span className="card-arrow">↗</span>
      </div>
    </button>
  );
}
function Config({ label, value }: { label: string; value: string }) {
  return (
    <div className="config-row">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
function Gate({ title, text }: { title: string; text: string }) {
  return (
    <div className="gate-card">
      <div className="gate-icon">
        <Check size={15} />
      </div>
      <div>
        <strong>{title}</strong>
        <p>{text}</p>
      </div>
    </div>
  );
}
function ReleaseStep({
  n,
  title,
  text,
  state,
}: {
  n: string;
  title: string;
  text: string;
  state: string;
}) {
  return (
    <div className="release-step">
      <div className="release-number">{n}</div>
      <div className="release-copy">
        <strong>{title}</strong>
        <p>{text}</p>
      </div>
      <span
        className={state === 'NEXT' ? 'release-state next' : 'release-state'}
      >
        {state}
      </span>
    </div>
  );
}

export default App;
