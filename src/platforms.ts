/*
 * The platforms a step can name: shown as words on the card ("Ad · Google Ads") and offered in the Style tab.
 * Brand names belong to their owners.
 */
export type Platform = { id: string; name: string };

export const PLATFORMS: Platform[] = ([
  ['airtable', "Airtable"], ['brevo', "Brevo"], ['caldotcom', "Cal.com"], ['calendly', "Calendly"], ['canva', "Canva"], ['discord', "Discord"],
  ['facebook', "Facebook"], ['framer', "Framer"], ['gamma', "Gamma"], ['gmail', "Gmail"], ['google', "Google"], ['googleads', "Google Ads"],
  ['googleanalytics', "Google Analytics"], ['googledocs', "Google Docs"], ['googlemeet', "Google Meet"], ['googlesheets', "Google Sheets"], ['gumroad', "Gumroad"], ['hubspot', "HubSpot"],
  ['instagram', "Instagram"], ['linkedin', "LinkedIn"], ['mailchimp', "MailChimp"], ['medium', "Medium"], ['meta', "Meta"], ['notion', "Notion"],
  ['paypal', "PayPal"], ['pinterest', "Pinterest"], ['posthog', "PostHog"], ['reddit', "Reddit"], ['shopify', "Shopify"], ['skool', "Skool"],
  ['slack', "Slack"], ['spotify', "Spotify"], ['squarespace', "Squarespace"], ['stripe', "Stripe"], ['substack', "Substack"], ['telegram', "Telegram"],
  ['threads', "Threads"], ['tiktok', "TikTok"], ['trustpilot', "Trustpilot"], ['typeform', "Typeform"], ['webflow', "Webflow"], ['whatsapp', "WhatsApp"],
  ['wix', "Wix"], ['wordpress', "WordPress"], ['x', "X"], ['youtube', "YouTube"], ['zapier', "Zapier"], ['zoom', "Zoom"],
] as const).map(([id, name]) => ({ id, name }));
const BY_ID = new Map(PLATFORMS.map((p) => [p.id, p]));
export const platformById = (id: string | undefined) => (id ? BY_ID.get(id) : undefined);

// Most specific first: "Google Ads" must win over "Google".
const RULES: [RegExp, string][] = [
  [/\bmeta\b|facebook ads/i, 'meta'], [/google ads|adwords/i, 'googleads'], [/google meet/i, 'googlemeet'],
  [/google sheets/i, 'googlesheets'], [/google docs/i, 'googledocs'], [/google analytics|\bga4\b/i, 'googleanalytics'],
  [/linkedin/i, 'linkedin'], [/\bskool\b/i, 'skool'], [/\bslack\b/i, 'slack'], [/\bcanva\b/i, 'canva'], [/\bgamma\b/i, 'gamma'],
  [/instagram|\breels?\b/i, 'instagram'], [/facebook/i, 'facebook'], [/youtube/i, 'youtube'], [/tiktok/i, 'tiktok'],
  [/twitter|\bx\.com\b|\bon x\b/i, 'x'], [/threads/i, 'threads'], [/pinterest/i, 'pinterest'], [/reddit/i, 'reddit'],
  [/whatsapp/i, 'whatsapp'], [/telegram/i, 'telegram'], [/discord/i, 'discord'], [/gmail/i, 'gmail'],
  [/mailchimp/i, 'mailchimp'], [/brevo|sendinblue/i, 'brevo'], [/substack/i, 'substack'], [/^medium\b|medium\.com|\bon medium\b/i, 'medium'],
  [/typeform/i, 'typeform'], [/calendly/i, 'calendly'], [/cal\.com|\(cal\)/i, 'caldotcom'], [/\bzoom\b/i, 'zoom'],
  [/stripe/i, 'stripe'], [/paypal/i, 'paypal'], [/shopify/i, 'shopify'], [/gumroad/i, 'gumroad'],
  [/wordpress/i, 'wordpress'], [/webflow/i, 'webflow'], [/framer/i, 'framer'], [/\bwix\b/i, 'wix'],
  [/squarespace/i, 'squarespace'], [/notion/i, 'notion'], [/airtable/i, 'airtable'], [/hubspot/i, 'hubspot'],
  [/zapier/i, 'zapier'], [/posthog/i, 'posthog'], [/spotify|podcast/i, 'spotify'], [/trustpilot/i, 'trustpilot'],
  [/organic search|google search|\bseo\b|\bgoogle\b/i, 'google'],
];

/** The platform a step names in its title or description, if any. */
export function detectPlatform(text: string): string | undefined {
  return RULES.find(([re]) => re.test(text))?.[1];
}

/** A step's platform, named on its card: its own choice, else what its words name. 'none' turns it off. */
export function platformOf(data: { label: string; note?: string; platform?: string }): Platform | undefined {
  if (data.platform === 'none') return undefined;
  return platformById(data.platform) ?? platformById(detectPlatform(`${data.label} ${data.note ?? ''}`));
}

