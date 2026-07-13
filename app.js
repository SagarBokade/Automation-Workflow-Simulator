// ==========================================================================
// AUTOFLOW SIMULATION ENGINE
// ==========================================================================

// Global state context
const ctx = {
  // Variables (can be customized via settings)
  senderEmail: 'ops-reporting@shiksha.edu',
  attachmentName: 'college_research_dataset.zip',
  folderName: 'research_workspace',
  privixEndpoint: 'https://vault.privix.net/v1/shiksha-records',
  snowPriority: '3',
  delayMs: 1000,
  errorStep: 'none', // none, email, extract, privix, snow

  // Runtime State
  state: 'idle', // idle, running, paused, error, completed
  currentStep: 0, // 0 to 10 (0 is idle/not started, 1-10 are steps)
  files: [], // Array representing virtual directory tree
  incidentId: null,
  isPrivixConnected: false,
  isSnowConnected: false,
  approvalResolver: null, // Callback for step 9 approval wait
};

// UI Elements
const el = {
  btnStart: document.getElementById('btn-start'),
  btnPause: document.getElementById('btn-pause'),
  btnStep: document.getElementById('btn-step'),
  btnReset: document.getElementById('btn-reset'),
  btnSettings: document.getElementById('btn-settings'),
  selectSpeed: document.getElementById('select-speed'),
  flowStatusDot: document.getElementById('flow-status-dot'),
  flowStatusText: document.getElementById('flow-status-text'),
  terminal: document.getElementById('terminal-output'),
  btnClearLogs: document.getElementById('btn-clear-logs'),
  fileTree: document.getElementById('file-tree-container'),
  treeEmptyMsg: document.getElementById('tree-empty-message'),
  explorerPath: document.getElementById('explorer-path'),
  
  // Privix Widget
  privixStatus: document.getElementById('privix-status'),
  privixEmpty: document.getElementById('privix-empty'),
  privixDetails: document.getElementById('privix-details'),
  privixFileName: document.getElementById('privix-file-name'),
  privixHash: document.getElementById('privix-hash'),
  privixTime: document.getElementById('privix-time'),
  privixProgressFill: document.getElementById('privix-progress-fill'),

  // ServiceNow Widget
  snowStatus: document.getElementById('snow-status'),
  snowEmpty: document.getElementById('snow-empty'),
  snowDetails: document.getElementById('snow-details'),
  snowTicketId: document.getElementById('snow-ticket-id'),
  snowTicketState: document.getElementById('snow-ticket-state'),
  snowTicketPriority: document.getElementById('snow-ticket-priority'),
  snowTicketDesc: document.getElementById('snow-ticket-desc'),

  // Settings drawer
  settingsDrawer: document.getElementById('settings-drawer'),
  settingsForm: document.getElementById('settings-form'),
  btnCloseSettings: document.getElementById('btn-close-settings'),
  drawerOverlay: document.getElementById('drawer-overlay'),
  setEmailSender: document.getElementById('set-email-sender'),
  setAttachmentName: document.getElementById('set-attachment-name'),
  setFolderName: document.getElementById('set-folder-name'),
  setPrivixEndpoint: document.getElementById('set-privix-endpoint'),
  setSnowPriority: document.getElementById('set-snow-priority'),
  setSimSpeed: document.getElementById('set-sim-speed'),

  // Approval Modal
  modalApproval: document.getElementById('modal-approval'),
  btnApprovalApprove: document.getElementById('btn-approval-approve'),
  btnApprovalReject: document.getElementById('btn-approval-reject'),
  modalPkgName: document.getElementById('modal-pkg-name'),
  modalPkgFiles: document.getElementById('modal-pkg-files'),
  modalPkgIncident: document.getElementById('modal-pkg-incident'),
  modalPkgVault: document.getElementById('modal-pkg-vault'),
};

// SVG icons helper
const icons = {
  folder: `<svg viewBox="0 0 20 20" fill="currentColor"><path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z"/></svg>`,
  zip: `<svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4zm2 6h2v2H6v-2zm2-3H6v2h2V7zm2 3h2v2h-2v-2zm2-3h-2v2h2V7zm-6 6h2v2H6v-2zm8 0h-2v2h2v-2z" clip-rule="evenodd"/></svg>`,
  file: `<svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clip-rule="evenodd"/></svg>`,
};

// ==========================================================================
// CORE SIMULATOR HELPERS
// ==========================================================================

// Logging utility
function log(msg, type = 'info') {
  const line = document.createElement('div');
  line.className = `log-line log-${type}`;
  
  const timestamp = new Date().toLocaleTimeString();
  line.textContent = `[${timestamp}] ${msg}`;
  el.terminal.appendChild(line);
  el.terminal.scrollTop = el.terminal.scrollHeight;
}

// Generate Incident ID
function generateIncidentId() {
  const num = Math.floor(1000000 + Math.random() * 9000000);
  return `INC${num}`;
}

// virtual File tree rendering
function addVirtualFile(path, isFolder = false, type = 'file') {
  ctx.files.push({ path, isFolder, type });
  updateFileTree();
}

function removeVirtualFolder(folderPrefix) {
  ctx.files = ctx.files.filter(f => !f.path.startsWith(folderPrefix));
  updateFileTree();
}

function clearVirtualFiles() {
  ctx.files = [];
  updateFileTree();
}

function updateFileTree() {
  if (ctx.files.length === 0) {
    el.treeEmptyMsg.style.display = 'block';
    el.fileTree.innerHTML = '';
    el.fileTree.appendChild(el.treeEmptyMsg);
    return;
  }
  el.treeEmptyMsg.style.display = 'none';

  // Sort files logically: folders first, then by depth, then alphabetically
  const sorted = [...ctx.files].sort((a, b) => {
    if (a.isFolder && !b.isFolder) return -1;
    if (!a.isFolder && b.isFolder) return 1;
    return a.path.localeCompare(b.path);
  });

  el.fileTree.innerHTML = '';
  
  sorted.forEach(file => {
    const node = document.createElement('div');
    node.className = 'tree-node';
    
    // Add indentation based on path depth
    const parts = file.path.split('/');
    if (parts.length > 1) {
      node.style.marginLeft = `${(parts.length - 1) * 16}px`;
      node.classList.add('tree-node-indent');
    }

    const name = parts[parts.length - 1];
    
    if (file.isFolder) {
      node.classList.add('tree-node-folder');
      node.innerHTML = `${icons.folder}<span>${name}</span>`;
    } else {
      node.classList.add('tree-node-file');
      if (file.type === 'zip') {
        node.classList.add('zip-file');
        node.innerHTML = `${icons.zip}<span>${name}</span>`;
      } else {
        node.classList.add('doc-file');
        node.innerHTML = `${icons.file}<span>${name}</span>`;
      }
    }
    el.fileTree.appendChild(node);
  });
}

// Set global workflow state
function setWorkflowState(state) {
  ctx.state = state;
  
  // Status Bar classes
  el.flowStatusDot.className = 'status-dot';
  if (state === 'running') {
    el.flowStatusDot.classList.add('active');
    el.flowStatusText.textContent = `Running Step ${ctx.currentStep}/10`;
    el.btnStart.disabled = true;
    el.btnPause.disabled = false;
    el.btnStep.disabled = true;
  } else if (state === 'paused') {
    el.flowStatusDot.classList.add('paused');
    el.flowStatusText.textContent = `Paused (Step ${ctx.currentStep})`;
    el.btnStart.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor" class="icon"><path d="M8 5.14v14l11-7-11-7z"/></svg> Resume`;
    el.btnStart.disabled = false;
    el.btnPause.disabled = true;
    el.btnStep.disabled = false;
  } else if (state === 'error') {
    el.flowStatusDot.classList.add('error');
    el.flowStatusText.textContent = `Stopped on Error (Step ${ctx.currentStep})`;
    el.btnStart.disabled = true;
    el.btnPause.disabled = true;
    el.btnStep.disabled = true;
  } else if (state === 'completed') {
    el.flowStatusDot.classList.add('success');
    el.flowStatusText.textContent = `Completed`;
    el.btnStart.disabled = true;
    el.btnPause.disabled = true;
    el.btnStep.disabled = true;
  } else {
    el.flowStatusDot.classList.add('pulsing');
    el.flowStatusText.textContent = `Engine Idle`;
    el.btnStart.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor" class="icon"><path d="M8 5.14v14l11-7-11-7z"/></svg> Run`;
    el.btnStart.disabled = false;
    el.btnPause.disabled = true;
    el.btnStep.disabled = false;
  }
}

// Stepper card layout class updater
function updateStepperUI() {
  for (let i = 1; i <= 10; i++) {
    const card = document.getElementById(`step-${i}`);
    card.classList.remove('active', 'completed', 'paused', 'error');

    if (i < ctx.currentStep) {
      card.classList.add('completed');
    } else if (i === ctx.currentStep) {
      if (ctx.state === 'paused') {
        card.classList.add('paused');
      } else if (ctx.state === 'error') {
        card.classList.add('error');
      } else {
        card.classList.add('active');
      }
    }
  }
}

// Wait function respecting simulation speed
function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Reset entire simulator
function resetWorkflow() {
  log('[SYSTEM] Resetting automation workspace...', 'system');
  ctx.currentStep = 0;
  ctx.incidentId = null;
  ctx.isPrivixConnected = false;
  ctx.isSnowConnected = false;
  clearVirtualFiles();
  setWorkflowState('idle');
  updateStepperUI();

  // Reset Stepper Meta Texts
  document.getElementById('meta-step-1').textContent = 'Waiting for incoming email...';
  document.getElementById('meta-step-2').textContent = 'No download active.';
  document.getElementById('meta-step-3').textContent = 'Pending initialization.';
  document.getElementById('meta-step-4').textContent = 'No extraction pending.';
  document.getElementById('meta-step-5').textContent = 'Process idle.';
  document.getElementById('meta-step-6').textContent = 'Awaiting compilation.';
  document.getElementById('meta-step-7').textContent = 'Not uploaded.';
  document.getElementById('meta-step-8').textContent = 'No incident raised.';
  document.getElementById('meta-step-9').textContent = 'Awaiting trigger.';
  document.getElementById('meta-step-10').textContent = 'Pending execution.';

  // Reset external widgets UI
  el.privixStatus.className = 'badge badge-offline';
  el.privixStatus.textContent = 'Offline';
  el.privixEmpty.classList.remove('hidden');
  el.privixDetails.classList.add('hidden');
  el.privixProgressFill.style.width = '0%';

  el.snowStatus.className = 'badge badge-offline';
  el.snowStatus.textContent = 'Offline';
  el.snowEmpty.classList.remove('hidden');
  el.snowDetails.classList.add('hidden');
  el.snowTicketState.textContent = 'New';
  
  // Close Modals
  el.modalApproval.classList.remove('open');
  ctx.approvalResolver = null;
}

// ==========================================================================
// WORKFLOW STEPS IMPLEMENTATION
// ==========================================================================

const steps = [
  // STEP 1: Email Received
  {
    id: 1,
    execute: async () => {
      log('Establishing connection to IMAP Mailserver...', 'info');
      await wait(ctx.delayMs * 0.4);
      log('Polling inbox for data transmission triggers...', 'info');
      await wait(ctx.delayMs * 0.6);

      if (ctx.errorStep === 'email') {
        throw new Error('IMAP Server connection failed: Socket timeout. Unable to query inbox.');
      }

      log(`New email received from: "${ctx.senderEmail}"`, 'success');
      log(`Subject line detected: "[AutoSync] Deploying payload dataset"`, 'info');
      log(`Attachment cataloged: "${ctx.attachmentName}"`, 'info');

      document.getElementById('meta-step-1').textContent = `Sender: ${ctx.senderEmail}`;
    }
  },
  // STEP 2: Download Attachment
  {
    id: 2,
    execute: async () => {
      log(`Initiating stream download of attachment: "${ctx.attachmentName}"`, 'info');
      
      const steps = 4;
      for (let i = 1; i <= steps; i++) {
        await wait(ctx.delayMs / steps);
        const percent = Math.round((i / steps) * 100);
        log(`Streaming attachment package: ${percent}% completed...`, 'info');
        document.getElementById('meta-step-2').textContent = `Downloading: ${percent}%`;
      }
      
      addVirtualFile('temp', true);
      addVirtualFile(`temp/${ctx.attachmentName}`, false, 'zip');
      
      log(`Downloaded file successfully. Target: "C:\\Users\\ASUS\\Desktop\\Automation\\temp\\${ctx.attachmentName}"`, 'success');
      document.getElementById('meta-step-2').textContent = `Stored: temp/${ctx.attachmentName}`;
    }
  },
  // STEP 3: Create Folder
  {
    id: 3,
    execute: async () => {
      log(`Preparing core workspace environment directory...`, 'info');
      await wait(ctx.delayMs * 0.5);
      
      const corePath = ctx.folderName;
      log(`Creating folder tree structure: ${corePath}/`, 'info');
      
      addVirtualFile(`${corePath}`, true);
      addVirtualFile(`${corePath}/temp`, true);
      await wait(ctx.delayMs * 0.5);
      
      log(`Local storage node allocated at: "C:\\Users\\ASUS\\Desktop\\Automation\\${corePath}"`, 'success');
      document.getElementById('meta-step-3').textContent = `Created: ${corePath}/`;
    }
  },
  // STEP 4: Extract README
  {
    id: 4,
    execute: async () => {
      const corePath = ctx.folderName;
      log(`Decompressing "${ctx.attachmentName}" into "${corePath}/temp/" directory...`, 'cmd');
      await wait(ctx.delayMs * 0.5);

      if (ctx.errorStep === 'extract') {
        throw new Error('Decompression Exception: CRC Check mismatch. ZIP header is corrupted.');
      }

      // Add decompressed files
      addVirtualFile(`${corePath}/temp/README.md`, false, 'file');
      addVirtualFile(`${corePath}/temp/raw_dataset.csv`, false, 'file');
      addVirtualFile(`${corePath}/temp/manifest_input.json`, false, 'file');
      
      log(`Decompress process complete. Successfully extracted 3 assets.`, 'success');
      log(`Scanning "${corePath}/temp/README.md" for execution directives...`, 'info');
      await wait(ctx.delayMs * 0.5);
      
      log(`[PARSED README] Target: Format "raw_dataset.csv" into clean PDFs & process metadata summaries. Compile to release.`, 'info');
      document.getElementById('meta-step-4').textContent = `Parsed README instructions`;
    }
  },
  // STEP 5: Prepare Documents
  {
    id: 5,
    execute: async () => {
      const corePath = ctx.folderName;
      log(`Running compilation scripts on "raw_dataset.csv"...`, 'cmd');
      await wait(ctx.delayMs * 0.4);
      
      log(`Validating records. Mapping raw attributes to standardized layouts.`, 'info');
      await wait(ctx.delayMs * 0.3);
      
      addVirtualFile(`${corePath}/academic_research_report.pdf`, false, 'doc');
      log(`Generated visual publication asset: "${corePath}/academic_research_report.pdf"`, 'success');
      
      addVirtualFile(`${corePath}/processed_records.xlsx`, false, 'doc');
      log(`Compiled multi-sheet record asset: "${corePath}/processed_records.xlsx"`, 'success');
      
      addVirtualFile(`${corePath}/release_manifest.json`, false, 'file');
      log(`Generated build signature checksum file: "${corePath}/release_manifest.json"`, 'success');
      
      await wait(ctx.delayMs * 0.3);
      document.getElementById('meta-step-5').textContent = `Formatted 3 release files`;
    }
  },
  // STEP 6: Create ZIP
  {
    id: 6,
    execute: async () => {
      const corePath = ctx.folderName;
      log(`Archiving prepared deployment assets into release zip bundle...`, 'cmd');
      await wait(ctx.delayMs * 0.5);

      addVirtualFile(`${corePath}/shiksha_release_bundle.zip`, false, 'zip');
      log(`Generated compressed payload: "${corePath}/shiksha_release_bundle.zip" (Size: 1.84 MB)`, 'success');
      
      // Clean up temp directories
      log(`Running post-build cleanup routines...`, 'info');
      await wait(ctx.delayMs * 0.5);
      
      // Remove temp directory and folder
      removeVirtualFolder('temp');
      removeVirtualFolder(`${corePath}/temp`);
      log(`Removed temporary workspace directories. Build clean.`, 'info');
      
      document.getElementById('meta-step-6').textContent = `Created shiksha_release_bundle.zip`;
    }
  },
  // STEP 7: Upload to Privix
  {
    id: 7,
    execute: async () => {
      log(`Attempting secure socket handshake with Privix Cloud Endpoint...`, 'info');
      
      // Toggle Privix state
      ctx.isPrivixConnected = true;
      el.privixStatus.className = 'badge badge-online';
      el.privixStatus.textContent = 'Online';
      await wait(ctx.delayMs * 0.4);

      if (ctx.errorStep === 'privix') {
        el.privixStatus.className = 'badge badge-offline';
        el.privixStatus.textContent = 'Offline';
        throw new Error(`Privix HTTPS Connection Failed. SSL handshake error connecting to endpoint: ${ctx.privixEndpoint}`);
      }

      el.privixEmpty.classList.add('hidden');
      el.privixDetails.classList.remove('hidden');
      el.privixFileName.textContent = 'shiksha_release_bundle.zip';
      
      const fileHash = 'sha256-d7a8f3b2075a31eb93a89e93b1348123fe120c15928a9b2';
      el.privixHash.textContent = fileHash;
      el.privixTime.textContent = 'Uploading...';

      log(`Initiating encrypted binary upload of "shiksha_release_bundle.zip"`, 'info');
      const steps = 5;
      for (let i = 1; i <= steps; i++) {
        await wait(ctx.delayMs / steps);
        const percent = Math.round((i / steps) * 100);
        el.privixProgressFill.style.width = `${percent}%`;
      }
      
      el.privixTime.textContent = new Date().toLocaleTimeString();
      log(`Encrypted envelope successfully published to vault bucket.`, 'success');
      log(`Privix response: 201 Created. Hash matching verified.`, 'info');
      
      document.getElementById('meta-step-7').textContent = `Uploaded (Hash: ${fileHash.substring(7, 15)}...)`;
    }
  },
  // STEP 8: Create ServiceNow Incident
  {
    id: 8,
    execute: async () => {
      log(`Opening API channel to ServiceNow ITSM instance...`, 'info');
      ctx.isSnowConnected = true;
      el.snowStatus.className = 'badge badge-online';
      el.snowStatus.textContent = 'Online';
      await wait(ctx.delayMs * 0.4);

      if (ctx.errorStep === 'snow') {
        el.snowStatus.className = 'badge badge-offline';
        el.snowStatus.textContent = 'Offline';
        throw new Error('ServiceNow Incident Engine unreachable: 401 Unauthorized gateway credentials.');
      }

      ctx.incidentId = generateIncidentId();
      el.snowEmpty.classList.add('hidden');
      el.snowDetails.classList.remove('hidden');
      
      el.snowTicketId.textContent = ctx.incidentId;
      el.snowTicketState.textContent = 'New';
      
      let pText = '3 - Moderate';
      if (ctx.snowPriority === '1') pText = '1 - Critical';
      if (ctx.snowPriority === '2') pText = '2 - High';
      if (ctx.snowPriority === '4') pText = '4 - Low';
      
      el.snowTicketPriority.textContent = pText;
      el.snowTicketDesc.textContent = `AutoFlow package upload confirmation: file shiksha_release_bundle.zip verified in Privix secure vault storage.`;

      log(`Created incident report ticket: ${ctx.incidentId}`, 'success');
      log(`ServiceNow values: State=New, Priority=${pText}`, 'info');
      
      document.getElementById('meta-step-8').textContent = `Incident ${ctx.incidentId} Created`;
    }
  },
  // STEP 9: Wait for User Approval
  {
    id: 9,
    execute: async () => {
      log(`System paused. Dispatching notification trigger to Operations Supervisor...`, 'warn');
      log(`Awaiting supervisor response to release payload...`, 'warn');

      document.getElementById('meta-step-9').textContent = 'Awaiting Manual Sign-off';
      
      // Update incident details in modal
      el.modalPkgName.textContent = 'shiksha_release_bundle.zip';
      el.modalPkgFiles.textContent = '3 release assets compiled (PDF, XLSX, JSON)';
      el.modalPkgIncident.textContent = ctx.incidentId || 'INC0089182';
      el.modalPkgVault.textContent = ctx.privixEndpoint;

      // Update state to paused
      setWorkflowState('paused');
      updateStepperUI();

      // Show approval modal
      el.modalApproval.classList.add('open');

      // Create a promise that resolves when the user clicks approve/reject
      return new Promise((resolve, reject) => {
        ctx.approvalResolver = { resolve, reject };
      });
    }
  },
  // STEP 10: Finish
  {
    id: 10,
    execute: async () => {
      log(`Supervisor clearance verified. Finalizing transactions...`, 'info');
      await wait(ctx.delayMs * 0.5);

      if (ctx.isSnowConnected) {
        log(`Updating ServiceNow ticket ${ctx.incidentId} state to "Closed (Resolved)"...`, 'info');
        el.snowTicketState.textContent = 'Closed';
        await wait(ctx.delayMs * 0.3);
      }

      log(`Archiving runtime logs to persistent disk...`, 'info');
      await wait(ctx.delayMs * 0.3);
      
      log(`[SUCCESS] AutoFlow pipeline executed successfully. Idle state active.`, 'success');
      document.getElementById('meta-step-10').textContent = 'Pipeline execution successful';
    }
  }
];

// ==========================================================================
// SIMULATOR RUNNER ENGINE
// ==========================================================================

async function runStep() {
  if (ctx.state === 'error' || ctx.state === 'completed') {
    return;
  }

  ctx.currentStep++;
  updateStepperUI();
  setWorkflowState('running');

  const step = steps[ctx.currentStep - 1];
  log(`>>> [STEP ${step.id}/10] Starting: ${document.querySelector(`#step-${step.id} h3`).textContent}...`, 'cmd');

  try {
    await step.execute();
    log(`>>> [STEP ${step.id}/10] Finished: Success.`, 'success');
    
    // Update step UI status
    updateStepperUI();
    
    if (ctx.currentStep === 10) {
      setWorkflowState('completed');
    } else if (ctx.state === 'running') {
      // Auto-continue if running
      await wait(ctx.delayMs * 0.3);
      runWorkflow();
    }
  } catch (err) {
    log(`[FATAL ERROR] Step ${step.id} crashed: ${err.message}`, 'error');
    setWorkflowState('error');
    updateStepperUI();
  }
}

async function runWorkflow() {
  if (ctx.state === 'idle' || ctx.state === 'paused') {
    setWorkflowState('running');
  }

  if (ctx.state !== 'running') return;

  if (ctx.currentStep < 10) {
    runStep();
  }
}

function pauseWorkflow() {
  if (ctx.state === 'running') {
    setWorkflowState('paused');
    log('[SYSTEM] Execution paused by operator.', 'warn');
    updateStepperUI();
  }
}

// Handle User Approval responses
function handleApprovalResponse(approved) {
  el.modalApproval.classList.remove('open');
  
  if (!ctx.approvalResolver) return;

  if (approved) {
    log('[APPROVAL] Supervisor clearance GRANTED.', 'success');
    setWorkflowState('running');
    ctx.approvalResolver.resolve();
  } else {
    log('[APPROVAL] Supervisor clearance REJECTED.', 'error');
    if (ctx.isSnowConnected) {
      log(`Updating ServiceNow ticket ${ctx.incidentId} state to "Cancelled (Rejected)"`, 'warn');
      el.snowTicketState.textContent = 'Cancelled';
    }
    setWorkflowState('error');
    updateStepperUI();
    document.getElementById('meta-step-9').textContent = 'Rejected by Supervisor';
    ctx.approvalResolver.reject(new Error('Manual verification rejected by Operations Supervisor.'));
  }
  ctx.approvalResolver = null;
}

// ==========================================================================
// EVENT LISTENERS & INITIALIZATION
// ==========================================================================

function init() {
  // Simulator triggers
  el.btnStart.addEventListener('click', () => {
    if (ctx.state === 'idle' || ctx.state === 'paused') {
      runWorkflow();
    }
  });

  el.btnPause.addEventListener('click', pauseWorkflow);
  
  el.btnStep.addEventListener('click', () => {
    if (ctx.state === 'idle' || ctx.state === 'paused') {
      runStep();
    }
  });

  el.btnReset.addEventListener('click', resetWorkflow);

  // Speed Adjustment
  el.selectSpeed.addEventListener('change', (e) => {
    ctx.delayMs = parseInt(e.target.value, 10);
    log(`[SYSTEM] Speed changed: delay set to ${ctx.delayMs}ms`, 'system');
  });

  // Settings Panel events
  el.btnSettings.addEventListener('click', () => {
    el.setEmailSender.value = ctx.senderEmail;
    el.setAttachmentName.value = ctx.attachmentName;
    el.setFolderName.value = ctx.folderName;
    el.setPrivixEndpoint.value = ctx.privixEndpoint;
    el.setSnowPriority.value = ctx.snowPriority;
    el.setSimSpeed.value = ctx.delayMs;
    el.settingsDrawer.classList.add('open');
  });

  const closeSettings = () => {
    el.settingsDrawer.classList.remove('open');
  };
  el.btnCloseSettings.addEventListener('click', closeSettings);
  el.drawerOverlay.addEventListener('click', closeSettings);

  el.settingsForm.addEventListener('submit', (e) => {
    e.preventDefault();
    ctx.senderEmail = el.setEmailSender.value;
    ctx.attachmentName = el.setAttachmentName.value;
    ctx.folderName = el.setFolderName.value;
    ctx.privixEndpoint = el.setPrivixEndpoint.value;
    ctx.snowPriority = el.setSnowPriority.value;
    ctx.delayMs = parseInt(el.setSimSpeed.value, 10);
    
    // sync speed dropdown
    const opt = Array.from(el.selectSpeed.options).find(o => o.value == ctx.delayMs);
    if (opt) el.selectSpeed.value = ctx.delayMs;
    
    log('[SYSTEM] Configuration parameters updated. Reloading...', 'system');
    closeSettings();
    resetWorkflow();
  });

  // Clear Logs
  el.btnClearLogs.addEventListener('click', () => {
    el.terminal.innerHTML = '';
  });

  // Error Injector Toggles
  const errorButtons = document.querySelectorAll('.btn-err');
  errorButtons.forEach(btn => {
    btn.addEventListener('click', (e) => {
      errorButtons.forEach(b => b.classList.remove('active'));
      const trigger = e.target;
      trigger.classList.add('active');
      ctx.errorStep = trigger.getAttribute('data-err');
      log(`[SYSTEM] Error injector armed: step error point -> [${ctx.errorStep.toUpperCase()}]`, 'system');
    });
  });

  // Modal actions
  el.btnApprovalApprove.addEventListener('click', () => handleApprovalResponse(true));
  el.btnApprovalReject.addEventListener('click', () => handleApprovalResponse(false));

  // Visual card step clicks for information
  const cards = document.querySelectorAll('.step-card');
  cards.forEach(card => {
    card.addEventListener('click', () => {
      const stepNum = card.getAttribute('data-step');
      log(`[STEP DETAILS] Step ${stepNum}: ${card.querySelector('h3').textContent}. Detail focus triggered.`, 'system');
    });
  });

  log('[SYSTEM] All listeners initialized. Pipeline ready.', 'system');
}

// Run initializer
document.addEventListener('DOMContentLoaded', init);
init();
