export type DocStatus = 'raw' | 'recognized' | 'trusted';

export type Doc = {
  id: string;
  title: string;
  snippet: string;
  url: string;
  type: string;
  summary: string;
  status: DocStatus;
  generatedEntriesCount: number;
};

export const INITIAL_DOCS: Record<string, Doc> = {
  doc1: { id: 'doc1', title: 'Q3 Engineering All-Hands Transcript', snippet: '...we are standardizing on React 19 and Vite for all new frontend projects...', url: '/docs/eng/q3-allhands.pdf', type: 'PDF', summary: 'Transcript of the Q3 engineering all-hands meeting discussing frontend standardization.', status: 'trusted', generatedEntriesCount: 2 },
  doc2: { id: 'doc2', title: 'Frontend Architecture RFC', snippet: '...state management will be handled via React Context for simple apps, and Zustand for complex ones...', url: '/docs/eng/frontend-rfc.docx', type: 'DOCX', summary: 'RFC detailing the new frontend architecture and state management guidelines.', status: 'trusted', generatedEntriesCount: 1 },
  doc3: { id: 'doc3', title: 'HR Leave Policy 2026', snippet: '...employees are entitled to 20 days of PTO per year, accruing at 1.66 days per month...', url: '/docs/hr/leave-policy-2026.pdf', type: 'PDF', summary: 'Updated HR policy regarding paid time off and leave accrual for 2026.', status: 'raw', generatedEntriesCount: 0 },
  doc4: { id: 'doc4', title: 'Remote Work Guidelines', snippet: '...core hours are 10 AM to 3 PM in the employee\'s local time zone...', url: '/docs/hr/remote-work.pdf', type: 'PDF', summary: 'Guidelines and expectations for remote employees, including core working hours.', status: 'raw', generatedEntriesCount: 0 },
  doc5: { id: 'doc5', title: 'Incident Response SOP', snippet: '...Sev 1 incidents require immediate paging of the primary on-call engineer and the engineering manager...', url: '/docs/eng/incident-sop.md', type: 'MD', summary: 'Standard operating procedure for handling Sev 1 and Sev 2 incidents.', status: 'raw', generatedEntriesCount: 0 },
};

export type Paragraph = {
  id: string;
  text: string;
  sourceIds: string[];
};

export type Entry = {
  id: string;
  title: string;
  paragraphs: Paragraph[];
};

export type Book = {
  id: string;
  title: string;
  description: string;
  icon: string;
  entries: Entry[];
};

export type ReviewItem = {
  id: string;
  docId: string;
  targetBookId: string;
  generatedText: string;
  status: 'pending' | 'approved' | 'rejected';
};

export const MOCK_BOOKS: Book[] = [
  {
    id: 'b1',
    title: 'Engineering Playbook',
    description: 'Guidelines, standards, and best practices for the engineering team.',
    icon: 'Code',
    entries: [
      {
        id: 'e1',
        title: 'Frontend Standards',
        paragraphs: [
          { id: 'p1', text: 'All new frontend projects must be initialized using React 19 and Vite. This ensures fast build times and access to the latest concurrent features.', sourceIds: ['doc1'] },
          { id: 'p2', text: 'For state management, prefer React Context for localized state or simple applications. For complex, global state requirements, Zustand is the recommended library.', sourceIds: ['doc2'] }
        ]
      },
      {
        id: 'e2',
        title: 'Code Review Process',
        paragraphs: [
          { id: 'p3', text: 'Every pull request requires at least one approval from a code owner before merging.', sourceIds: [] },
          { id: 'p4', text: 'Reviewers should focus on logic, security, and performance. Formatting should be handled automatically by Prettier.', sourceIds: [] }
        ]
      },
      {
        id: 'e5',
        title: 'Incident Management',
        paragraphs: [
          { id: 'p9', text: 'A Sev 1 incident is defined as a critical issue affecting a large number of users or causing significant data loss.', sourceIds: ['doc5'] },
          { id: 'p10', text: 'Upon declaring a Sev 1, the primary on-call engineer and the engineering manager must be paged immediately via PagerDuty.', sourceIds: ['doc5'] }
        ]
      }
    ]
  },
  {
    id: 'b2',
    title: 'Employee Handbook',
    description: 'Company policies, benefits, and general information for all employees.',
    icon: 'BookOpen',
    entries: [
      {
        id: 'e3',
        title: 'Paid Time Off (PTO)',
        paragraphs: [
          { id: 'p5', text: 'Full-time employees receive 20 days of Paid Time Off (PTO) annually. This time accrues at a rate of approximately 1.66 days per month.', sourceIds: ['doc3'] },
          { id: 'p6', text: 'Up to 5 days of unused PTO can be carried over to the next calendar year.', sourceIds: ['doc3'] }
        ]
      },
      {
        id: 'e4',
        title: 'Remote Work',
        paragraphs: [
          { id: 'p7', text: 'We are a remote-first company. Employees can work from anywhere within their approved country of residence.', sourceIds: ['doc4'] },
          { id: 'p8', text: 'To facilitate synchronous collaboration, employees are expected to be online and available during the core hours of 10 AM to 3 PM in their local time zone.', sourceIds: ['doc4'] }
        ]
      }
    ]
  }
];
