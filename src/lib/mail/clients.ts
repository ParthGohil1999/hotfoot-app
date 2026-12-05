import * as Linking from 'expo-linking';
import { Alert, Share } from 'react-native';

export type MailDraftParams = {
  to: string[];
  subject: string;
  body: string;
};

export type MailClient = {
  id: string;
  name: string;
  /** Minimal URL for Linking.canOpenURL — must match a declared iOS/Android query scheme. */
  probeUrl: string;
  composeUrl: (draft: MailDraftParams) => string;
};

const enc = encodeURIComponent;

/** Known compose deep links — extend here for more clients. */
export const MAIL_CLIENTS: MailClient[] = [
  {
    id: 'gmail',
    name: 'Gmail',
    probeUrl: 'googlegmail:///co',
    composeUrl: ({ to, subject, body }) => {
      let url = `googlegmail:///co?subject=${enc(subject)}&body=${enc(body)}`;
      if (to.length) url += `&to=${enc(to.join(','))}`;
      return url;
    },
  },
  {
    id: 'outlook',
    name: 'Outlook',
    probeUrl: 'ms-outlook://',
    composeUrl: ({ to, subject, body }) => {
      let url = `ms-outlook://compose?subject=${enc(subject)}&body=${enc(body)}`;
      if (to.length) url += `&to=${enc(to.join(','))}`;
      return url;
    },
  },
  {
    id: 'spark',
    name: 'Spark',
    probeUrl: 'readdle-spark://',
    composeUrl: ({ to, subject, body }) => {
      let url = `readdle-spark://compose?subject=${enc(subject)}&body=${enc(body)}`;
      if (to.length) url += `&recipient=${enc(to.join(','))}`;
      return url;
    },
  },
  {
    id: 'yahoo',
    name: 'Yahoo Mail',
    probeUrl: 'ymail://',
    composeUrl: ({ to, subject, body }) => {
      let url = `ymail://mail/compose?subject=${enc(subject)}&body=${enc(body)}`;
      if (to.length) url += `&to=${enc(to.join(','))}`;
      return url;
    },
  },
  {
    id: 'default',
    name: 'Default mail app',
    probeUrl: 'mailto:',
    composeUrl: ({ to, subject, body }) =>
      `mailto:${enc(to.join(','))}?subject=${enc(subject)}&body=${enc(body)}`,
  },
];

const DEDICATED_CLIENTS = MAIL_CLIENTS.filter((c) => c.id !== 'default');

export async function listInstalledMailClients(): Promise<MailClient[]> {
  const checks = await Promise.all(
    DEDICATED_CLIENTS.map(async (client) => ({
      client,
      ok: await Linking.canOpenURL(client.probeUrl).catch(() => false),
    })),
  );
  return checks.filter((x) => x.ok).map((x) => x.client);
}

export function mailClientById(id: string): MailClient | undefined {
  return MAIL_CLIENTS.find((c) => c.id === id);
}

export type OpenMailDraftResult = {
  opened: boolean;
  clientName?: string;
  cancelled?: boolean;
};

function pickMailClient(clients: MailClient[]): Promise<MailClient | null> {
  const defaultClient = mailClientById('default')!;
  const options = [...clients, defaultClient];
  return new Promise((resolve) => {
    Alert.alert(
      'Choose mail app',
      'More than one mail app is installed. Which should open this draft?',
      [
        ...options.map((client) => ({
          text: client.name,
          onPress: () => resolve(client),
        })),
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
      ],
    );
  });
}

/** Open a draft; prompts for client when 2+ dedicated mail apps are installed. */
export async function openMailDraft(
  draft: MailDraftParams,
  opts?: { clientId?: string },
): Promise<OpenMailDraftResult> {
  const chosen = opts?.clientId ? mailClientById(opts.clientId) : undefined;
  if (chosen) {
    await Linking.openURL(chosen.composeUrl(draft));
    return { opened: true, clientName: chosen.name };
  }

  const installed = await listInstalledMailClients();
  let client: MailClient | null;

  if (installed.length >= 2) {
    client = await pickMailClient(installed);
    if (!client) return { opened: false, cancelled: true };
  } else if (installed.length === 1) {
    client = installed[0]!;
  } else {
    client = mailClientById('default')!;
  }

  try {
    await Linking.openURL(client.composeUrl(draft));
    return { opened: true, clientName: client.name };
  } catch {
    await Share.share({ message: `${draft.subject}\n\n${draft.body}` });
    return { opened: true, clientName: 'Share sheet' };
  }
}

export function toMailDraftParams(data: { to: string[]; subject: string; body: string }): MailDraftParams {
  return { to: data.to, subject: data.subject, body: data.body };
}
