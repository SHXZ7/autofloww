/** The ready-made workflows, shown on the Templates page and in the setup guide. */


const edge = (id, source, target) => ({ id, source, target })

// For a straight sequence, assign the canvas positions and connections in one place.
function sequence(meta, steps) {
  const nodes = steps.map(([type, label, data], i) => ({
    id: 'n' + (i + 1), type, position: { x: 160, y: 100 + 180 * i }, data: { label, ...data },
  }))
  const edges = nodes.slice(1).map((node, i) => edge('e' + (i + 1), nodes[i].id, node.id))
  return { ...meta, nodes, edges }
}

export const TEMPLATES = [
  {
    id: 1, category: 'AI', icon: '🤖', level: 'Starter', title: 'AI Content Generator',
    desc: 'Generate blog posts, captions, and copy with GPT on a schedule and send instantly.',
    tags: ['GPT', 'Email', 'Schedule'],
    useCase: 'Daily newsletter and content teams',
    nodes: [
      { id: 'n1', type: 'schedule', position: { x: 160, y: 100 }, data: { label: 'Schedule Node', cron: '0 9 * * *' } },
      { id: 'n2', type: 'gpt',      position: { x: 160, y: 300 }, data: { label: 'AI Content Writer', model: 'openai/gpt-oss-120b', prompt: 'Write a short engaging blog post about the latest AI trends.' } },
      { id: 'n3', type: 'email',    position: { x: 160, y: 500 }, data: { label: 'Email Node', to: '', subject: 'Your Daily AI Content', body: '' } },
    ],
    edges: [edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3')],
  },
  {
    id: 2, category: 'AI', icon: '📋', level: 'Starter', title: 'Document Summarizer',
    desc: 'Upload any document and get an AI-powered summary via email.',
    tags: ['AI', 'Email'],
    useCase: 'Quick doc reviews for legal and ops',
    nodes: [
      { id: 'n1', type: 'document_parser', position: { x: 160, y: 100 }, data: { label: 'Document Parser', file_path: '', supported_types: 'PDF, Word, Excel, Text' } },
      { id: 'n2', type: 'gpt',             position: { x: 160, y: 300 }, data: { label: 'AI Summarizer', model: 'openai/gpt-oss-120b', prompt: 'Summarize the following document content concisely:' } },
      { id: 'n3', type: 'email',           position: { x: 160, y: 500 }, data: { label: 'Email Summary', to: '', subject: 'Document Summary', body: '' } },
    ],
    edges: [edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3')],
  },
  {
    id: 3, category: 'AI', icon: '🎨', level: 'Intermediate', title: 'AI Image Pipeline',
    desc: 'Generate images from prompts and save them to Google Drive.',
    tags: ['Stability AI', 'Drive'],
    useCase: 'Creative teams producing campaign assets',
    nodes: [
      { id: 'n1', type: 'schedule',         position: { x: 160, y: 100 }, data: { label: 'Schedule Node', cron: '0 10 * * *' } },
      { id: 'n2', type: 'image_generation', position: { x: 160, y: 300 }, data: { label: 'Image Generator', prompt: 'A stunning futuristic city skyline at sunset', provider: 'stability', size: '1024x1024', quality: 'standard' } },
      { id: 'n3', type: 'file_upload',      position: { x: 160, y: 500 }, data: { label: 'Save to Drive', path: '', name: 'generated_image.png', mime_type: 'image/png', service: 'google_drive' } },
    ],
    edges: [edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3')],
  },
  {
    id: 4, category: 'Support', icon: '📧', level: 'Intermediate', title: 'Smart Email Responder',
    desc: 'Auto-respond to incoming requests with AI drafts and notify team channels.',
    tags: ['Webhook', 'GPT', 'Email', 'Discord'],
    useCase: 'Customer support and shared inbox automation',
    nodes: [
      { id: 'n1', type: 'webhook', position: { x: 160, y: 100 }, data: { label: 'Incoming Email Hook', method: 'POST', description: 'Triggered when email arrives' } },
      { id: 'n2', type: 'gpt',     position: { x: 160, y: 300 }, data: { label: 'Draft Reply', model: 'openai/gpt-oss-120b', prompt: 'Write a professional email reply to:' } },
      { id: 'n3', type: 'email',   position: { x: 160, y: 500 }, data: { label: 'Send Reply', to: '', subject: 'Re: Your Message', body: '' } },
      { id: 'n4', type: 'discord', position: { x: 430, y: 500 }, data: { label: 'Team Notification', webhook_url: '', message: 'Support reply sent for incoming request.', username: 'AutoFlow Bot' } },
    ],
    edges: [edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n3', 'n4')],
  },
  {
    id: 5, category: 'Communication', icon: '💬', level: 'Starter', title: 'Discord Notifier',
    desc: 'Post automated updates and alerts to a Discord channel.',
    tags: ['Discord', 'Schedule'],
    useCase: 'Ops and engineering notifications',
    nodes: [
      { id: 'n1', type: 'schedule', position: { x: 160, y: 100 }, data: { label: 'Schedule Node', cron: '0 9 * * 1-5' } },
      { id: 'n2', type: 'discord',  position: { x: 160, y: 300 }, data: { label: 'Discord Alert', webhook_url: '', message: '🚀 Daily AutoFlow update! Check out what\'s new.', username: 'AutoFlow Bot' } },
    ],
    edges: [edge('e1', 'n1', 'n2')],
  },
  {
    id: 6, category: 'Communication', icon: '📱', level: 'Starter', title: 'WhatsApp Alerts',
    desc: 'Send WhatsApp messages via Meta WhatsApp Cloud API to any contact.',
    tags: ['WhatsApp', 'Schedule'],
    useCase: 'Executive and field-team alerts',
    nodes: [
      { id: 'n1', type: 'schedule', position: { x: 160, y: 100 }, data: { label: 'Schedule Node', cron: '0 8 * * *' } },
      { id: 'n2', type: 'whatsapp', position: { x: 160, y: 300 }, data: { label: 'WhatsApp Alert', to: '', message: 'Good morning! Your AutoFlow daily digest is ready.' } },
    ],
    edges: [edge('e1', 'n1', 'n2')],
  },
  {
    id: 7, category: 'Data', icon: '📊', level: 'Intermediate', title: 'Sheet Data Processor',
    desc: 'Pull data from Google Sheets, process it with AI, and write back.',
    tags: ['G-Sheets', 'Qwen'],
    useCase: 'Automated analysis for reporting teams',
    nodes: [
      { id: 'n1', type: 'schedule',      position: { x: 160,  y: 100 }, data: { label: 'Schedule Node', cron: '0 7 * * *' } },
      { id: 'n2', type: 'google_sheets', position: { x: 160,  y: 300 }, data: { label: 'Read Sheet', operation: 'read', spreadsheet_id: '', range: 'Sheet1!A:Z', values: [] } },
      { id: 'n3', type: 'gpt',           position: { x: 160,  y: 500 }, data: { label: 'Analyze Data', model: 'qwen/qwen3.8-27b', prompt: 'Analyze only the supplied rows. Return one JSON object with summary, key_figures, anomalies and next_action. State any data limitations.' } },
      { id: 'n4', type: 'google_sheets', position: { x: 400,  y: 500 }, data: { label: 'Write Results', spreadsheet_id: '', range: 'Sheet2!A1', values: [] } },
    ],
    edges: [edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n3', 'n4')],
  },
  {
    id: 8, category: 'Data', icon: '📁', level: 'Starter', title: 'File Organizer',
    desc: 'Upload files to Google Drive automatically on a schedule.',
    tags: ['Drive', 'Schedule'],
    useCase: 'Archiving documents and media',
    nodes: [
      { id: 'n1', type: 'schedule',    position: { x: 160, y: 100 }, data: { label: 'Schedule Node', cron: '0 12 * * *' } },
      { id: 'n2', type: 'file_upload', position: { x: 160, y: 300 }, data: { label: 'Upload to Drive', path: '', name: '', mime_type: '', service: 'google_drive' } },
      { id: 'n3', type: 'discord',     position: { x: 160, y: 500 }, data: { label: 'Notify Upload', webhook_url: '', message: '📁 File uploaded to Google Drive successfully!', username: 'AutoFlow Bot' } },
    ],
    edges: [edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3')],
  },
  {
    id: 9, category: 'Automation', icon: '⏰', level: 'Intermediate', title: 'Daily Report Bot',
    desc: 'Generate and email a daily AI-written report on a cron schedule.',
    tags: ['Schedule', 'Email', 'GPT'],
    useCase: 'Executive daily briefings',
    nodes: [
      { id: 'n1', type: 'schedule',          position: { x: 160, y: 80  }, data: { label: 'Daily Trigger', cron: '0 8 * * *' } },
      { id: 'n2', type: 'gpt',               position: { x: 160, y: 250 }, data: { label: 'Write Report', model: 'openai/gpt-oss-120b', prompt: 'Report only verified operations metrics supplied in the input. If no source is connected, provide a daily operations checklist and clearly state that metrics are unavailable.' } },
      { id: 'n3', type: 'report_generator',  position: { x: 160, y: 420 }, data: { label: 'Generate PDF', title: 'Daily Report', content: '', format: 'pdf' } },
      { id: 'n4', type: 'email',             position: { x: 160, y: 590 }, data: { label: 'Email Report', to: '', subject: 'Daily Report — AutoFlow', body: 'Please find the daily report attached.' } },
    ],
    edges: [edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n3', 'n4')],
  },
  {
    id: 10, category: 'Automation', icon: '🔗', level: 'Starter', title: 'Webhook Processor',
    desc: 'Receive a webhook, process the payload with AI, then notify.',
    tags: ['Webhook', 'Discord'],
    useCase: 'Instant event interpretation and routing',
    nodes: [
      { id: 'n1', type: 'webhook', position: { x: 160, y: 100 }, data: { label: 'Receive Webhook', method: 'POST', description: 'Incoming event trigger' } },
      { id: 'n2', type: 'gpt',     position: { x: 160, y: 300 }, data: { label: 'Process Payload', model: 'openai/gpt-oss-120b', prompt: 'Analyze this webhook payload and summarize the key event:' } },
      { id: 'n3', type: 'discord', position: { x: 160, y: 500 }, data: { label: 'Discord Notify', webhook_url: '', message: '', username: 'AutoFlow Bot' } },
    ],
    edges: [edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3')],
  },
  {
    id: 11, category: 'Marketing', icon: '📲', level: 'Intermediate', title: 'Social Media Autoposter',
    desc: 'Publish an AI-written post to X every day.',
    tags: ['X (Twitter)', 'Schedule', 'GPT'],
    useCase: 'Marketing publishing workflows',
    nodes: [
      { id: 'n1', type: 'schedule',    position: { x: 160, y: 100 }, data: { label: 'Daily Schedule', cron: '0 10 * * *' } },
      { id: 'n2', type: 'gpt',         position: { x: 160, y: 300 }, data: { label: 'Generate Post', model: 'openai/gpt-oss-120b', prompt: 'Write an engaging social media post about AI automation. Keep it under 280 characters.' } },
      { id: 'n3', type: 'social_media',position: { x: 160, y: 500 }, data: { label: 'Post to Twitter', platform: 'twitter', content: '', image_path: '', webhook_url: '' } },
    ],
    edges: [edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3')],
  },
  {
    id: 12, category: 'AI', icon: '🌪️', level: 'Starter', title: 'Q&A Bot',
    desc: 'Answer questions sent to a webhook and post the answers to Discord.',
    tags: ['Qwen', 'Webhook'],
    useCase: 'Internal help channels',
    nodes: [
      { id: 'n1', type: 'webhook', position: { x: 160, y: 100 }, data: { label: 'Question Hook', method: 'POST', description: 'Receives incoming question' } },
      { id: 'n2', type: 'gpt',     position: { x: 160, y: 300 }, data: { label: 'Answer Question', model: 'qwen/qwen3.8-27b', prompt: 'Answer the following question concisely and accurately:' } },
      { id: 'n3', type: 'discord', position: { x: 160, y: 500 }, data: { label: 'Post Answer', webhook_url: '', message: '', username: 'Q&A Bot' } },
    ],
    edges: [edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3')],
  },
  {
    id: 13, category: 'Sales', icon: '🧲', level: 'Advanced', title: 'Inbound Lead Qualification',
    desc: 'Capture inbound form leads, score them with AI, log to Sheets, and alert sales.',
    tags: ['Webhook', 'GPT', 'G-Sheets', 'Email', 'Discord'],
    useCase: 'Revenue teams triaging inbound leads',
    nodes: [
      { id: 'n1', type: 'webhook',       position: { x: 160, y: 100 }, data: { label: 'Lead Form Webhook', method: 'POST', description: 'Inbound lead capture' } },
      { id: 'n2', type: 'gpt',           position: { x: 160, y: 280 }, data: { label: 'Lead Scoring AI', output_format: 'lead', model: 'openai/gpt-oss-120b', prompt: 'Score this lead from 1-100 and return reasoning plus qualification status.' } },
      { id: 'n3', type: 'google_sheets', position: { x: 160, y: 460 }, data: { label: 'Log Lead', spreadsheet_id: '', range: 'Leads!A1', values: [] } },
      { id: 'n4', type: 'email',         position: { x: 430, y: 460 }, data: { label: 'Email Sales', to: '', subject: '', body: '' } },
      { id: 'n5', type: 'discord',       position: { x: 700, y: 460 }, data: { label: 'Sales Channel Alert', webhook_url: '', message: '', username: 'AutoFlow Bot' } },
    ],
    edges: [edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n3', 'n4'), edge('e4', 'n4', 'n5')],
  },
  {
    id: 14, category: 'Support', icon: '📮', level: 'Advanced', title: 'Gmail Ticket Digest',
    desc: 'Check Gmail every five minutes and share each new ticket summary by email and Discord.',
    tags: ['Gmail Trigger', 'GPT', 'Email', 'Discord'],
    useCase: 'Support team handoff and daily standup',
    nodes: [
      { id: 'n1', type: 'gmail_trigger', position: { x: 160, y: 100 }, data: { label: 'Support Inbox Trigger', query: 'label:inbox subject:(issue OR ticket)', label_filter: 'INBOX', poll_interval: 5 } },
      { id: 'n2', type: 'gpt',           position: { x: 160, y: 280 }, data: { label: 'Ticket Summarizer', model: 'openai/gpt-oss-120b', prompt: 'Summarize this support request in four short labeled lines covering issue, customer impact, urgency with evidence, and next action. Omit private contact details.' } },
      { id: 'n3', type: 'email',         position: { x: 160, y: 460 }, data: { label: 'Send Digest', to: '', subject: 'Support Ticket Digest', body: '' } },
      { id: 'n4', type: 'discord',       position: { x: 430, y: 460 }, data: { label: 'Support Channel Ping', webhook_url: '', message: '', username: 'AutoFlow Bot' } },
    ],
    edges: [edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n3', 'n4')],
  },
  {
    id: 15, category: 'Data', icon: '🧾', level: 'Advanced', title: 'Invoice Extraction Pipeline',
    desc: 'Parse invoices, extract structured fields with AI, push to Sheets, and notify finance.',
    tags: ['Document Parser', 'GPT', 'G-Sheets', 'Email'],
    useCase: 'Finance back-office automation',
    nodes: [
      { id: 'n1', type: 'document_parser', position: { x: 160, y: 100 }, data: { label: 'Parse Invoice', file_path: '' } },
      { id: 'n2', type: 'gpt',             position: { x: 160, y: 280 }, data: { label: 'Extract Invoice Fields', output_format: 'invoice', model: 'openai/gpt-oss-120b', prompt: 'Extract vendor, invoice number, due date, currency, total, tax, and line-item summary.' } },
      { id: 'n3', type: 'google_sheets',   position: { x: 160, y: 460 }, data: { label: 'Write to AP Sheet', spreadsheet_id: '', range: 'Invoices!A1', values: [] } },
      { id: 'n4', type: 'email',           position: { x: 430, y: 460 }, data: { label: 'Notify Finance', to: '', subject: '', body: '' } },
    ],
    edges: [edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n3', 'n4')],
  },
  {
    id: 16, category: 'Marketing', icon: '🚀', level: 'Advanced', title: 'Launch Asset Factory',
    desc: 'Generate launch copy + visuals, archive assets to Drive, then auto-post to social.',
    tags: ['Schedule', 'GPT', 'Stability AI', 'Drive', 'X (Twitter)'],
    useCase: 'Product marketing launch days',
    nodes: [
      { id: 'n1', type: 'schedule',         position: { x: 160, y: 100 }, data: { label: 'Launch Trigger', cron: '0 9 * * 1' } },
      { id: 'n2', type: 'gpt',              position: { x: 160, y: 260 }, data: { label: 'Write Launch Copy', model: 'openai/gpt-oss-120b', prompt: 'Write one ready-to-publish X post under 280 characters with a clear call to action. Avoid invented product claims.' } },
      { id: 'n3', type: 'image_generation', position: { x: 160, y: 420 }, data: { label: 'Generate Hero Visual', prompt: 'A clean product launch hero visual with modern gradient and UI mockup', provider: 'stability', size: '1024x1024', quality: 'standard' } },
      { id: 'n4', type: 'file_upload',      position: { x: 430, y: 420 }, data: { label: 'Archive in Drive', path: '', name: 'launch_asset.png', mime_type: 'image/png', service: 'google_drive' } },
      { id: 'n5', type: 'social_media',     position: { x: 700, y: 420 }, data: { label: 'Publish to Social', platform: 'twitter', content: '', image_path: '', webhook_url: '' } },
      { id: 'n6', type: 'discord',          position: { x: 970, y: 420 }, data: { label: 'Marketing Team Ping', webhook_url: '', message: 'Launch asset pipeline complete and posted.', username: 'AutoFlow Bot' } },
    ],
    edges: [edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n3', 'n4'), edge('e4', 'n4', 'n5'), edge('e5', 'n5', 'n6'), edge('e6', 'n2', 'n5'), edge('e7', 'n3', 'n5')],
  },
  {
    id: 17, category: 'Automation', icon: '🛠️', level: 'Advanced', title: 'Incident Triage Workflow',
    desc: 'Analyze incident payloads, create a response summary, and escalate over multiple channels.',
    tags: ['Webhook', 'GPT', 'Delay', 'Discord', 'Email', 'WhatsApp'],
    useCase: 'SRE and incident response teams',
    nodes: [
      { id: 'n1', type: 'webhook',  position: { x: 160, y: 100 }, data: { label: 'Incident Webhook', method: 'POST', description: 'Receives incident payload from monitoring tool' } },
      { id: 'n2', type: 'gpt',      position: { x: 160, y: 260 }, data: { label: 'Incident Classifier', model: 'openai/gpt-oss-120b', prompt: 'Lead with SEV1-4 and observed impact. Separate confirmed symptoms from possible causes. Give the immediate action and suggested owner role. Flag missing evidence.' } },
      { id: 'n3', type: 'delay',    position: { x: 160, y: 420 }, data: { label: 'Escalation Delay', duration: 1, unit: 'minutes' } },
      { id: 'n4', type: 'discord',  position: { x: 430, y: 420 }, data: { label: 'Incident Channel Alert', webhook_url: '', message: '', username: 'AutoFlow Bot' } },
      { id: 'n5', type: 'email',    position: { x: 700, y: 420 }, data: { label: 'Email On-Call', to: '', subject: 'Incident Escalation', body: '' } },
      { id: 'n6', type: 'whatsapp', position: { x: 970, y: 420 }, data: { label: 'WhatsApp Escalation', to: '', message: 'Incident escalation generated. Check Discord/Email now.' } },
    ],
    edges: [edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n3', 'n4'), edge('e4', 'n4', 'n5'), edge('e5', 'n5', 'n6')],
  },
  {
    id: 18, category: 'Data', icon: '📈', level: 'Advanced', title: 'Weekly KPI Board Update',
    desc: 'Read KPI sheet, generate narrative insights, write executive summary, and distribute.',
    tags: ['Schedule', 'G-Sheets', 'GPT', 'Email'],
    useCase: 'Leadership reporting and PMO',
    nodes: [
      { id: 'n1', type: 'schedule',      position: { x: 160, y: 100 }, data: { label: 'Weekly Trigger', cron: '0 8 * * 1' } },
      { id: 'n2', type: 'google_sheets', position: { x: 160, y: 260 }, data: { label: 'Read KPI Source', operation: 'read', spreadsheet_id: '', range: 'Metrics!A:Z', values: [] } },
      { id: 'n3', type: 'gpt',           position: { x: 160, y: 420 }, data: { label: 'Generate Insight Narrative', model: 'openai/gpt-oss-120b', prompt: 'Use only the source rows. Return one JSON object with period, wins, risks, anomalies and recommended_actions. Cite figures and units. Leave unsupported claims null.' } },
      { id: 'n4', type: 'google_sheets', position: { x: 430, y: 420 }, data: { label: 'Write Executive Summary', spreadsheet_id: '', range: 'ExecSummary!A1', values: [] } },
      { id: 'n5', type: 'email',         position: { x: 700, y: 420 }, data: { label: 'Send KPI Digest', to: '', subject: 'Weekly KPI Executive Digest', body: '' } },
    ],
    edges: [edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n3', 'n4'), edge('e4', 'n4', 'n5')],
  },
  sequence({
    id: 19, category: 'AI', icon: '⛵', level: 'Starter', title: 'Cloudflare FLUX Image',
    desc: 'Run once to create a square watercolor with FLUX.1 Schnell. Change the prompt to try another scene.',
    tags: ['Cloudflare Workers AI', 'FLUX', 'Image'], useCase: 'Testing image generation without sending or uploading anything',
  }, [
    ['image_generation', 'Draw a paper sailboat', { provider: 'cloudflare', size: '1024x1024', prompt: 'An orange paper sailboat on a blue lake, misty pine forests at sunrise, watercolor on textured paper.' }],
  ]),
  sequence({
    id: 20, category: 'AI', icon: '🖼️', level: 'Starter', title: 'Gemini Banner to Drive',
    desc: 'Generate a wide banner with Gemini and save the image to Google Drive.',
    tags: ['Gemini', 'Image', 'Google Drive'], useCase: 'Newsletter headers and website artwork',
  }, [
    ['image_generation', 'Design a wide banner', { provider: 'gemini', size: '1792x1024', prompt: 'Wide editorial photograph of handmade ceramics on a sunlit shelf. Leave the left third clear for a headline. No lettering.' }],
    ['file_upload', 'Save banner to Drive', { service: 'google_drive', path: '', name: '', mime_type: '' }],
  ]),
  sequence({
    id: 21, category: 'Communication', icon: '💬', level: 'Starter', title: 'Slack Standup Reminder',
    desc: 'Post a weekday reminder at 9 AM. Choose a Slack channel or use your connected webhook.',
    tags: ['Slack', 'Schedule'], useCase: 'Daily check-ins for remote teams',
  }, [
    ['schedule', 'Weekdays at 9 AM', { cron: '0 9 * * 1-5' }],
    ['slack', 'Ask for standup updates', { channel: '', webhook_url: '', message: 'What did you finish yesterday? What will you work on today? Please flag any blockers in this thread.' }],
  ]),
  sequence({
    id: 22, category: 'Data', icon: '📝', level: 'Intermediate', title: 'Meeting Notes to Notion',
    desc: 'Upload a transcript, extract decisions and assigned tasks, and create a page in a shared Notion database.',
    tags: ['Document', 'AI', 'Notion'], useCase: 'Project meetings and client calls',
  }, [
    ['document_parser', 'Read meeting transcript', { file_path: '' }],
    ['gpt', 'Extract decisions and actions', { model: 'openai/gpt-oss-120b', prompt: 'List decisions, unresolved questions and tasks from the transcript. Include owners and deadlines only when explicitly stated.' }],
    ['notion', 'Create meeting notes', { database_id: '', title: 'Meeting decisions and actions', content: '' }],
  ]),
  sequence({
    id: 23, category: 'Sales', icon: '📇', level: 'Intermediate', title: 'Demo Requests to Airtable',
    desc: 'Send name, email and company fields from a form webhook to matching columns in your Airtable table.',
    tags: ['Webhook', 'Airtable'], useCase: 'Collecting new demo requests',
  }, [
    ['webhook', 'Receive demo request', { method: 'POST', description: 'Send a JSON object with Name, Email and Company fields.' }],
    ['airtable', 'Add prospect record', { base_id: '', table_name: '', fields: {} }],
  ]),
  sequence({
    id: 24, category: 'Support', icon: '📨', level: 'Intermediate', title: 'Gmail Feedback to Slack',
    desc: 'Watch for feedback in Gmail and send a short Gemini summary to Slack.',
    tags: ['Gmail', 'Gemini', 'Slack'], useCase: 'Sharing customer feedback with product teams',
  }, [
    ['gmail_trigger', 'Watch for feedback', { query: 'in:inbox subject:feedback', label_filter: 'INBOX', poll_interval: 5 }],
    ['gemini', 'Summarize feedback', { model: 'google/gemini-flash-latest', prompt: 'Summarize the feedback and the requested improvement in two short sentences. Omit personal details, account identifiers and links.' }],
    ['slack', 'Share feedback summary', { channel: '', webhook_url: '', message: '' }],
  ]),
  sequence({
    id: 25, category: 'Automation', icon: '🔗', level: 'Starter', title: 'Webhook to Custom API',
    desc: 'Forward an incoming webhook as a POST request. Enter your destination URL before running.',
    tags: ['Webhook', 'REST API', 'POST'], useCase: 'Connecting a form to an internal business app',
  }, [
    ['webhook', 'Receive form submission', { method: 'POST', description: 'Accept form data as JSON.' }],
    ['api_action', 'Forward submission', { url: '', method: 'POST', headers: {}, body: { payload: '{{upstream}}' } }],
  ]),
  sequence({
    id: 26, category: 'Automation', icon: '🌐', level: 'Intermediate', title: 'API Status to Slack',
    desc: 'Enter a public status endpoint. Every hour, forward the first 300 characters of a successful response to Slack.',
    tags: ['Schedule', 'REST API', 'GET', 'Slack'], useCase: 'Sharing brief service status updates',
  }, [
    ['schedule', 'Every hour', { cron: '0 * * * *' }],
    ['api_action', 'Fetch service status', { url: '', method: 'GET', headers: {}, body: {} }],
    ['slack', 'Share status response', { channel: '', webhook_url: '', message: '' }],
  ]),
  sequence({
    id: 27, category: 'Marketing', icon: '📣', level: 'Starter', title: 'LinkedIn Announcement',
    desc: 'Enter a finished announcement. Running this step publishes it publicly on your LinkedIn profile.',
    tags: ['LinkedIn', 'Social post'], useCase: 'Publishing approved text updates',
  }, [
    ['social_media', 'Publish public LinkedIn post', { platform: 'linkedin', content: '' }],
  ]),
  sequence({
    id: 28, category: 'Data', icon: '📄', level: 'Starter', title: 'Project Checklist PDF',
    desc: 'Create a sample PDF on demand. No API keys, connected accounts or outgoing messages required.',
    tags: ['PDF', 'Report', 'Local'], useCase: 'Testing your first workflow or preparing a launch checklist',
  }, [
    ['report_generator', 'Create checklist PDF', { title: 'Project launch checklist', format: 'pdf', content: '## Before launch\n- Confirm the owner and release date.\n- Test the customer journey.\n- Review the rollback plan.\n\n## After launch\n- Check customer feedback.\n- Record follow-up tasks.' }],
  ]),
  sequence({
    id: 29, category: 'Data', icon: '📑', level: 'Intermediate', title: 'Spreadsheet to Word Report',
    desc: 'Choose a Google Sheet, summarize the rows and save an editable Word report to Drive.',
    tags: ['Google Sheets', 'AI', 'Word', 'DOCX', 'Drive'], useCase: 'Preparing an editable operations review',
  }, [
    ['google_sheets', 'Read source rows', { operation: 'read', spreadsheet_id: '', range: 'A1:Z100', values: [] }],
    ['gpt', 'Write operations review', { model: 'openai/gpt-oss-120b', prompt: 'Summarize only the rows provided. Include notable changes, unresolved issues and suggested follow-up questions. Quote the supporting numbers.' }],
    ['report_generator', 'Create Word report', { title: 'Operations review', format: 'docx', content: '' }],
    ['file_upload', 'Archive report in Drive', { service: 'google_drive', path: '', name: 'operations-review.docx', mime_type: '' }],
  ]),
  sequence({
    id: 30, category: 'Support', icon: '🎫', level: 'Advanced', title: 'Support Requests to Notion and Slack',
    desc: 'Summarize a support form, create a Notion ticket and notify the team in Slack.',
    tags: ['Webhook', 'AI', 'Notion', 'Slack'], useCase: 'Tracking support requests in a shared queue',
  }, [
    ['webhook', 'Receive support request', { method: 'POST', description: 'Include the issue, product and impact.' }],
    ['gpt', 'Prepare ticket summary', { model: 'openai/gpt-oss-120b', prompt: 'Describe the issue, impact, and a suggested next step in three lines. Omit contact details and secrets.' }],
    ['notion', 'Record support ticket', { database_id: '', title: 'New support request', content: '' }],
    ['slack', 'Notify support team', { channel: '', webhook_url: '', message: '' }],
  ]),
  sequence({
    id: 31, category: 'Finance', icon: '🧾', level: 'Advanced', title: 'Invoice Intake and Exception Review',
    desc: 'Watch for invoices, extract structured fields, log each invoice, and flag missing or unusual details for finance.',
    tags: ['Gmail', 'AI', 'Google Sheets', 'Discord'], useCase: 'Accounts payable intake and finance review',
  }, [
    ['gmail_trigger', 'Watch for invoices', { query: 'in:inbox subject:(invoice OR bill OR receipt)', label_filter: 'INBOX', poll_interval: 5 }],
    ['gpt', 'Extract and validate invoice', { output_format: 'invoice', model: 'openai/gpt-oss-120b', prompt: 'Extract vendor, invoice number, invoice date, due date, currency, subtotal, tax, total and line-item summary. Flag missing fields, duplicate invoice numbers and unusual totals. Return one JSON object with the extracted fields and a review_status of Ready or Review plus concise evidence.' }],
    ['google_sheets', 'Log invoice for review', { operation: 'append', spreadsheet_id: '', range: 'Invoices!A1', values: [] }],
    ['discord', 'Alert finance', { webhook_url: '', message: 'New invoice processed. Review the extracted fields and any validation flags.', username: 'AutoFlow Finance' }],
  ]),
  sequence({
    id: 32, category: 'Support', icon: '⏱️', level: 'Advanced', title: 'Support SLA Triage',
    desc: 'Classify incoming support emails, summarize impact, record a ticket, and alert the support channel with urgency evidence.',
    tags: ['Gmail', 'AI', 'Notion', 'Slack'], useCase: 'Support queues that need consistent triage',
  }, [
    ['gmail_trigger', 'Watch support inbox', { query: 'in:inbox (support OR help OR issue OR bug)', label_filter: 'INBOX', poll_interval: 5 }],
    ['gpt', 'Classify urgency and next action', { model: 'openai/gpt-oss-120b', prompt: 'Return one JSON object with issue_summary, customer_impact, urgency as Low, Medium or High, evidence, suggested_owner_role and next_action. Separate confirmed facts from assumptions and omit private contact details.' }],
    ['notion', 'Record support ticket', { database_id: '', title: 'New support ticket', content: '' }],
    ['slack', 'Notify support channel', { channel: '', webhook_url: '', message: 'New support ticket triaged. Review urgency, impact and next action.', username: 'AutoFlow Support' }],
  ]),
  sequence({
    id: 33, category: 'Sales', icon: '🎯', level: 'Advanced', title: 'Sales Follow-up Pipeline',
    desc: 'Capture a lead with qualification context, score it, log the complete record, and notify sales with a recommended next action.',
    tags: ['Form', 'AI', 'Google Sheets', 'Email', 'Discord'], useCase: 'Inbound demo requests and sales routing',
  }, [
    ['webhook', 'Capture qualified lead', { method: 'POST', lead_form: 'on', description: 'Collect a new sales lead and qualification context.', form_fields: [
      { name: 'name', label: 'Full name', type: 'text', required: true, max_length: 100, autocomplete: 'name' },
      { name: 'email', label: 'Email address', type: 'email', required: true, max_length: 254, autocomplete: 'email' },
      { name: 'company', label: 'Company', type: 'text', required: true, max_length: 150, autocomplete: 'organization' },
      { name: 'phone', label: 'Phone number', type: 'tel', required: false, max_length: 32, autocomplete: 'tel' },
      { name: 'interest', label: 'What do you need?', type: 'textarea', required: true, max_length: 2000 },
      { name: 'budget', label: 'Budget range', type: 'text', required: false, max_length: 120, custom: true },
      { name: 'timeline', label: 'Target timeline', type: 'text', required: false, max_length: 120, custom: true },
    ] }],
    ['gpt', 'Score and route lead', { output_format: 'lead', model: 'openai/gpt-oss-120b', prompt: 'Score this lead from 1-100 using stated need, budget, timeline and fit. Return score, qualification as Qualified, Nurture or Review, reasoning grounded in the submitted fields, and next_action for sales.' }],
    ['google_sheets', 'Log complete lead', { operation: 'append', spreadsheet_id: '', range: 'Leads!A1', values: [] }],
    ['email', 'Send sales follow-up', { to: '', subject: 'We received your request', body: 'Thanks for reaching out. A member of our team will follow up with next steps.' }],
    ['discord', 'Alert sales channel', { webhook_url: '', message: 'New lead scored and logged. Review the recommended next action.', username: 'AutoFlow Sales' }],
  ]),
]
