// Shared fictional records for database setup and isolated documentation captures.
export type DemoCompany = {
  name: string;
  slug: string;
  people: Array<{ name: string; email: string; role: 'owner' | 'admin' | 'member' | 'viewer' }>;
  project: {
    key: string;
    name: string;
    issues: Array<{
      title: string;
      type: 'story' | 'task' | 'bug';
      status: number;
      points: number | null;
    }>;
  };
};
export const trails: DemoCompany = {
  name: 'Lanka Trails Ltd',
  slug: 'lanka-trails',
  people: [
    { name: 'Kamal Silva', email: 'kamal@lankatrails.example', role: 'owner' },
    { name: 'Nimal Perera', email: 'nimal@lankatrails.example', role: 'admin' },
    { name: 'Sara Fernando', email: 'sara@lankatrails.example', role: 'member' },
    { name: 'Ravi Kumar', email: 'ravi@lankatrails.example', role: 'viewer' },
  ],
  project: {
    key: 'LTW',
    name: 'Lanka Trails Website',
    issues: [
      { title: 'Homepage hero redesign', type: 'story', status: 1, points: 5 },
      { title: 'Booking form validation', type: 'task', status: 2, points: 3 },
      { title: 'Tour detail page layout', type: 'story', status: 0, points: 8 },
      { title: 'Fix broken gallery on mobile', type: 'bug', status: 3, points: 2 },
      { title: 'Add Sinhala and Tamil language switch', type: 'story', status: 0, points: null },
    ],
  },
};
