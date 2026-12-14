export type Guide = {
  group: string;
  title: string;
  steps: string[];
  link?: [string, string];
  access?: 'admin' | 'create';
};

export const guides: Guide[] = [
  {
    group: 'Getting started',
    title: 'How do I take my first issue from start to finish?',
    steps: [
      'Choose your company in the top bar. Select a project in the sidebar to open its Board. On a phone, open the menu first. The sidebar shows up to five projects and prioritises recent visits. Select Projects to search by name or key.',
      'Choose Add issue. For example, create a Task called “Update the pricing page”. Give it an assignee and a due date. Under Reference images, choose or drop PNG or JPEG files, or paste a screenshot before saving.',
      'Move it to In progress when work starts. Open the issue to add a file or ask a teammate for feedback with an @mention.',
      'When the work is finished, move it to Done. Use History to see who moved it and when. Your project may use different status names.',
    ],
    link: ['Open board', 'project/board'],
  },
  {
    group: 'Getting started',
    title: 'Join, create or switch companies',
    steps: [
      'For an invitation, sign in with the email address that received it. Follow the invitation link and accept. Check Home for pending invitations if you have no active company.',
      'Starting your own workspace? Choose Create company, fill in the details and submit. You become its owner.',
      'Use the company switcher at the top to change workspaces. If a project disappears, check the selected company and ask an admin to check your project membership.',
    ],
    link: ['Create company', '/create-company'],
  },
  {
    group: 'Getting started',
    title: 'Find your work and search across projects',
    steps: [
      'Home shows upcoming work and recent changes. My work groups your assigned issues by progress. Use the tabs to narrow the list.',
      'Open Search from the sidebar or use the search field in the top bar. Try an issue key such as WEB-12 or part of a title.',
      'Use filters to narrow the results. Clear filters if an expected issue is missing. Select a result to open it.',
    ],
    link: ['Search issues', '/search'],
  },
  {
    group: 'Projects & issues',
    title: 'Create a project and add teammates',
    steps: [
      'Choose New project. Enter the name and check its short key. With the key WEB, the first issue is WEB-1. The key cannot be changed later.',
      'Save the project. Owners and admins can open Settings and use Project members to choose an existing teammate and add them.',
      'If someone is missing, invite them to the company first. Project membership also gives access to the project chat.',
    ],
    link: ['New project', '/projects/new'],
    access: 'create',
  },
  {
    group: 'Projects & issues',
    title: 'Which of the five issue types should I use?',
    steps: [
      'Epic — a large goal, such as launching a shop. Use it to describe the overall scope.',
      'Story — something a user should be able to do, such as saving a delivery address.',
      'Task — a specific job, such as writing the delivery email.',
      'Bug — something broken. Include what happened, what you expected and how to reproduce it.',
      'Subtask — one part of another issue, such as testing the email on a phone. Choose a parent issue when creating it.',
    ],
    link: ['Open board', 'project/board'],
  },
  {
    group: 'Projects & issues',
    title: 'Edit, assign and estimate an issue',
    steps: [
      'Open an issue and choose Edit. The assignee is responsible for the work. The reporter is the person who created it.',
      'Use Priority for urgency and Due date for the deadline. Story points estimate relative effort. If a small change is 1 point, your team might estimate a more complex change at 3.',
      'Separate labels with commas, then save your changes. Use Full page to give a long discussion more room.',
    ],
    link: ['My work', '/my-work'],
  },
  {
    group: 'Projects & issues',
    title: 'Find subtasks and link related issues',
    steps: [
      'Open a parent issue and choose Add subtask. On the board, use Subtasks only to find child issues and check their parent.',
      'Use Link issue when two separate pieces of work affect each other. Choose another issue and read the direction of the relationship before saving.',
      'Blocks means the other issue must wait. Duplicates means both describe the same work. Relates to connects useful context without a dependency. Choose Save link.',
    ],
    link: ['Open board', 'project/board'],
  },
  {
    group: 'Projects & issues',
    title: 'Hand off an issue to the next person',
    steps: [
      'Open an issue assigned to you. Next to Assignee, choose Hand off.',
      'Select the teammate taking over. Keep the current status or choose another open stage such as In review. Write a required comment explaining the problem or next step. Waymark mentions the selected teammate for you. Choose Confirm handoff.',
      'The new assignee can finish the work, return it to you for changes, or pass it to another teammate. Only the current assignee can move a handed-off issue to Done. Project workflow rules still apply.',
    ],
  },
  {
    group: 'Projects & issues',
    title: 'Move cards on desktop or mobile',
    steps: [
      'Use Kanban for columns or List for rows. Filter by Incomplete or Completed to check what remains.',
      'Drag a card using its handle, or use its status control. On a phone, tap Move issue and choose the destination.',
      'If a move fails, check the message. The destination may be full, the issue may need points or an assignee, or the workflow may restrict that move.',
    ],
    link: ['Open board', 'project/board'],
  },
  {
    group: 'Planning',
    title: 'Plan a sprint from the backlog',
    steps: [
      'The backlog holds work waiting to be scheduled. A sprint is a set of issues the team plans to finish together.',
      'Open Backlog, choose Create sprint, enter a name, goal and dates, then Save sprint. Move issues into the sprint by dragging or using Move to…',
      'Estimate issues before starting so the report records the planned points. Choose Start sprint and confirm. Only one sprint can be active in a project.',
      'At the end, choose Complete sprint. Select where unfinished issues should go and confirm. Expand Completed sprints to review earlier work.',
    ],
    link: ['Open backlog', 'project/backlog'],
  },
  {
    group: 'Planning',
    title: 'Track deadlines in Calendar',
    steps: [
      'Set a due date using Edit on an issue. Calendar shows dated issues across your projects and the end dates of active sprints.',
      'Pink marks overdue work, orange means due today, blue means upcoming, green means completed and purple marks a sprint ending.',
      'Hover over a deadline or focus it with the keyboard. On a phone, tap an agenda entry. Choose Open issue or Open board to continue.',
      'Use the arrows to change months. Today brings you back to the current month.',
    ],
    link: ['Open calendar', '/calendar'],
  },
  {
    group: 'Planning',
    title: 'Read reports and export CSV data',
    steps: [
      'Open Reports and select a sprint. Burndown shows how much work remains. Use sprint dates and estimated points to get a meaningful chart.',
      'Velocity shows how many points the team finished in past sprints. Use it to plan the next sprint.',
      'Cumulative flow shows the whole project over 14 days. Hover or tap a bar to see how many issues were in each stage on that day. If work keeps building up in one stage, check what is holding it there.',
      'Use View report data for the numbers behind the charts. Export CSV downloads a spreadsheet-friendly file.',
    ],
    link: ['Open reports', 'project/reports'],
  },
  {
    group: 'Communication',
    title: 'Comment, mention someone or check who is viewing',
    steps: [
      'Use Comments for decisions about one issue. Type @ and start entering a name, choose the teammate from the suggestions and send. The mention appears in blue.',
      'Your messages appear on the right. Other people’s messages appear on the left. Use History to review changes to the issue.',
      'The eye and viewing count show who currently has the issue open. Presence updates automatically when you enter or leave. Use notification preferences to control alerts.',
    ],
    link: ['My work', '/my-work'],
  },
  {
    group: 'Communication',
    title: 'Use project chat and reply to messages',
    steps: [
      'Open Chats and choose a project, or select Chat inside a project. Use this space for discussions that involve the whole team.',
      'Type a message and use @ to mention a teammate. Open the three dots on a message to reply or see available editing and deletion options.',
      'Use the magnifying glass to find earlier messages and the members icon to check who is in the chat.',
    ],
    link: ['Open chats', '/chats'],
  },
  {
    group: 'Communication',
    title: 'Upload, download or remove attachments',
    steps: [
      'When creating or editing an issue, choose, drop or paste reference images below Description. Save to attach them alongside existing files.',
      'In an issue, open Attachments. In chat, use the paperclip. Choose a file or drag it into the upload area. On a phone, use the file picker.',
      'Use PNG, JPEG or PDF files up to 2 MB. In chat, check the selected file before sending.',
      'Tap a shared file to preview it. In chat, open the three dots on the message and choose Save to device. In an issue, use the download icon. To remove an issue attachment, use the trash icon if available, check the filename and confirm. Deletion is permanent.',
    ],
    link: ['Open chats', '/chats'],
  },
  {
    group: 'Communication',
    title: 'Manage notifications, email and sound',
    steps: [
      'Open the bell for unread alerts. Select an alert to open the related work. Mark all as read clears the unread count.',
      'Choose Preferences. Use the bell and mail columns to choose delivery for each activity. Check chat messages and comment mentions separately.',
      'Turn on Notification sound in this browser and try the preview. If it is silent, interact with the page, unmute the tab and check your device volume.',
      'If email is missing, check spam and ask a company admin to verify the outgoing mailbox.',
    ],
    link: ['Notification preferences', '/settings/notifications'],
  },
  {
    group: 'Administration',
    title: 'Understand roles and invite members',
    steps: [
      'Owners and admins can invite people from Members. Enter the email address, choose the role and send. After acceptance, add the person to the relevant projects.',
      'Viewers can read accessible projects and use project chat. Members can also create projects, work on issues, comment and manage sprints.',
      'Admins manage members, project settings, workflows and mail. Owners also control company exports, chat retention and company deletion. Admins cannot change owners.',
    ],
    link: ['Company members', '/members'],
  },
  {
    group: 'Administration',
    title: 'Set up statuses and work-in-progress limits',
    steps: [
      'Owners and admins can open a project, choose Settings, then Workflow. In Statuses, choose Add status, give it a name, category and colour, then save.',
      'For example, add Quality Check in the In progress category and set its work-in-progress (WIP) limit to 1. A second issue must wait until the first leaves.',
      'Use the ordering controls to arrange columns. New issues start in the first To do status. The Done category determines which issues count as completed.',
      'When deleting a status that contains issues, select a destination for those issues first. If none is available, check the allowed moves.',
    ],
    link: ['Open workflow', 'project/workflow'],
    access: 'admin',
  },
  {
    group: 'Administration',
    title: 'Why is there only one “Allow this move” checkbox?',
    steps: [
      'Each transition rule controls one direction. In Workflow, choose Transition rules. Set From to In review and To to Done.',
      'Check Allow this move to permit that route, or clear it to block it. Set any requirements, such as story points, and select Save rule.',
      'Choose a different From and To to edit another rule. To require points for every route into Done, repeat this for each allowed starting status.',
      'The reverse move has its own rule. Leaving all roles unchecked allows everyone who already has move permission, subject to the other requirements.',
    ],
    link: ['Open workflow', 'project/workflow'],
    access: 'admin',
  },
  {
    group: 'Administration',
    title: 'Archive or restore a project',
    steps: [
      'Owners and admins can open project Settings and choose Archive project. Confirm the project name in the prompt. Archiving hides the project and chat while keeping the work.',
      'To find archived projects, select the Projects heading in the sidebar. Open the three dots beside New project and choose Archived projects.',
      'Open the archived project and select Restore project to make it active again.',
    ],
    link: ['Open projects', '/projects'],
  },
  {
    group: 'Administration',
    title: 'Connect a company mailbox and test delivery',
    steps: [
      'Owners and admins can open Settings → Mail. Choose the provider and follow its authorization steps, or use the SMTP details from your mail provider.',
      'Check the sender name and address. Save the settings and choose Send test email. Look in the inbox of the account you signed in with.',
      'If verification fails, check the provider settings and Sender domain help. Never paste a mailbox password into an issue or chat.',
    ],
    link: ['Mail settings', '/settings/mail'],
    access: 'admin',
  },
  {
    group: 'Account & privacy',
    title: 'Change appearance or reset your password',
    steps: [
      'In Settings → Theme, choose an appearance or match your device. Your preference is saved to your profile.',
      'In Settings → Account, enter your current password, then enter the new password twice. Choose Change password. Other sessions are signed out.',
      'If you cannot sign in, use the password recovery link on the sign-in page. Enter your account email, open the reset email and choose a new password.',
    ],
    link: ['Account settings', '/settings/account'],
  },
  {
    group: 'Account & privacy',
    title: 'Download data, review activity or delete an account',
    steps: [
      'In Settings → Privacy, choose Download my data for a personal export. File details are included without file contents. Store the download privately.',
      'Owners and admins can review the latest 100 company events in Audit log. Owners can also download company data or change how long chat history is kept.',
      'Shortening retention permanently removes older messages and chat files at the next cleanup. Download anything you need first.',
      'Under Settings → Account, deletion is immediate. It signs you out and keeps shared contributions under Deleted user. You cannot delete your account while you own a company.',
      'Company deletion affects everyone. Only an owner can schedule it by typing the company name and confirming their password. Use Cancel deletion on the same page within seven days to stop it.',
    ],
    link: ['Settings → Privacy', '/settings/privacy'],
  },
];
