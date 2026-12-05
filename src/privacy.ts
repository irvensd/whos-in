export const privacyUpdated = 'December 5, 2026';

export const privacySections: { heading: string; paragraphs: string[] }[] = [
  {
    heading: 'The short version',
    paragraphs: [
      "Who's In is a pickleball app for a regular group. It stores the account you create, the games you join, and the payment notes the host records. It does not take card numbers, sell information, or show ads.",
    ],
  },
  {
    heading: 'Your account',
    paragraphs: [
      'When you create an account, Who\'s In stores your name and email address. Your password is kept by Supabase, the service that signs you in. Other players cannot see the password or the email.',
      'You can also save a Venmo username and a Cash App cashtag on your profile. Those are optional. The pay buttons on a game use the handles the host saves for the group.',
      'Signed-in players can find your display name and username. Privacy & Safety controls who can see your playing details and photo. Who’s In stores requests, connections, and blocks so they work across devices.',
      'Favorites are private to your account. Discovery filters and player suggestions use playing details visible to the signed-in player.',
    ],
  },
  {
    heading: 'Player safety',
    paragraphs: [
      'Blocking removes your connection and prevents direct player discovery, profile and photo access, and new connection requests between you. Shared groups and games may still show essential attendance and payment information to the people allowed to see it.',
      'Link invitations can still be shared. Your group and game invitation preferences apply to direct invitations when available. Group organizers can separately restrict rejoining their group.',
      'On Supabase you can submit a private report and view its status. The player you report does not receive the report. Authorized reviewers can use it to evaluate conduct and record their decisions.',
    ],
  },
  {
    heading: 'The group',
    paragraphs: [
      'A group stores its name, home court, invite code, and whether it is public or private. Each game stores the date, time, court, number of courts, player cap, and court cost. Your reply is In, Out, Maybe, or a place on the waitlist.',
      'A host can add a guest by name. A guest does not get an account.',
      'People in the group can see your name and your reply. They cannot see whether someone else has paid. The person running that week can see who has paid.',
      'A public group can be found by name before someone joins. A private group stays closed until someone uses the invite code. An invite you share includes the group name, the day, and the code or link.',
    ],
  },
  {
    heading: 'Payments',
    paragraphs: [
      "Who's In does not take card numbers and does not hold the court money. Pay with Venmo and Pay with Cash App open those apps with the amount filled in. Those companies handle the payment under their own rules. Who's In does not receive a copy of that payment.",
      'The host can record that money arrived, including the amount and whether it was cash, Venmo, Cash App, or another method. That record is for the person running the week.',
    ],
  },
  {
    heading: 'Phone alerts',
    paragraphs: [
      'Some Who’s In servers can send shared-game alerts. When you enable alerts, that server uses a device notification token for delivery. An alert already delivered may remain on your device.',
    ],
  },
  {
    heading: 'Who else handles the data',
    paragraphs: [
      "Account and group data is stored with Supabase so the same account works on the next phone. Who's In does not sell information and does not use it to track you across other companies' apps and websites.",
    ],
  },
  {
    heading: 'How long it stays',
    paragraphs: [
      'Group records can remain while the group exists. Private reports and moderation audit records may remain after account deletion. Account references are removed from reports when an account is deleted, and information provided in the report text may remain.',
    ],
  },
  {
    heading: 'Delete your account',
    paragraphs: [
      'On your profile, Delete account removes the account. Your name comes off every game. If you created a group and other players remain, the next player becomes the host. If no player with an account remains, the group is removed. This cannot be undone.',
    ],
  },
  {
    heading: 'Children',
    paragraphs: [
      "Who's In is not for children under 13, and it does not knowingly collect their information.",
    ],
  },
  {
    heading: 'Changes',
    paragraphs: [
      'If this policy changes, the date at the top changes with it.',
    ],
  },
  {
    heading: 'Contact',
    paragraphs: [
      'Questions about this policy go to irvensdupuy@gmail.com.',
    ],
  },
];
