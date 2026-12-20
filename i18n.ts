const dict: any = {
  en: {
    app: 'Life Management', login: 'Login', register: 'Register', email: 'Email', password: 'Password', name: 'Name', logout: 'Logout',
    dashboard: 'Dashboard', accounts: 'My Money', money: 'Income & Expenses', budgets: 'Plans & Budgets', reports: 'Reports', settings: 'Settings',
    total: 'Total balance', allocated: 'Allocated', available: 'Available', monthIncome: 'Income (this month)', monthExpense: 'Expenses (this month)',
    income: 'Income', expense: 'Expense', transfer: 'Transfer', amount: 'Amount', account: 'Account', category: 'Category', source: 'Source',
    note: 'Note', payee: 'Payee', save: 'Save', add: 'Add', from: 'From', to: 'To', type: 'Type', currency: 'Currency', opening: 'Opening balance',
    budget: 'Budget', none: 'None', allocate: 'Allocate', returnFunds: 'Return', allocatedAmt: 'Allocated', spent: 'Spent', remaining: 'Remaining',
    start: 'Start', end: 'End', reverse: 'Reverse', recent: 'Recent transactions', empty: 'Nothing here yet.', alerts: 'Budget alerts',
    overBudget: 'Over budget', nearLimit: 'Near limit', netFlow: 'Net cash flow', savingsRate: 'Savings rate', language: 'Language', workspace: 'Workspace',
    newBusiness: 'New business workspace', create: 'Create', aiNote: 'Figures are derived from your ledger. Suggestions are not financial advice.',
    bySource: 'Income by source', expByCat: 'Spending by category', addAccount: 'Add account', newBudget: 'New budget', planName: 'Plan (optional)',
    confirmReverse: 'Reverse this transaction? A matching reversal entry will be posted.',
  },
  sw: {
    app: 'Usimamizi wa Maisha', login: 'Ingia', register: 'Jisajili', email: 'Barua pepe', password: 'Nenosiri', name: 'Jina', logout: 'Toka',
    dashboard: 'Dashibodi', accounts: 'Pesa Zangu', money: 'Mapato & Matumizi', budgets: 'Mipango & Bajeti', reports: 'Ripoti', settings: 'Mipangilio',
    total: 'Jumla ya salio', allocated: 'Iliyotengwa', available: 'Iliyopo', monthIncome: 'Mapato (mwezi huu)', monthExpense: 'Matumizi (mwezi huu)',
    income: 'Mapato', expense: 'Matumizi', transfer: 'Uhamisho', amount: 'Kiasi', account: 'Akaunti', category: 'Kundi', source: 'Chanzo',
    note: 'Maelezo', payee: 'Mlipwaji', save: 'Hifadhi', add: 'Ongeza', from: 'Kutoka', to: 'Kwenda', type: 'Aina', currency: 'Sarafu', opening: 'Salio la kuanzia',
    budget: 'Bajeti', none: 'Hakuna', allocate: 'Tenga', returnFunds: 'Rudisha', allocatedAmt: 'Iliyotengwa', spent: 'Iliyotumika', remaining: 'Iliyobaki',
    start: 'Mwanzo', end: 'Mwisho', reverse: 'Batilisha', recent: 'Miamala ya hivi karibuni', empty: 'Hakuna kitu bado.', alerts: 'Tahadhari za bajeti',
    overBudget: 'Imevuka bajeti', nearLimit: 'Karibu na kikomo', netFlow: 'Mtiririko halisi wa fedha', savingsRate: 'Kiwango cha akiba', language: 'Lugha', workspace: 'Eneo la kazi',
    newBusiness: 'Eneo jipya la biashara', create: 'Unda', aiNote: 'Takwimu zinatokana na leja yako. Mapendekezo si ushauri wa kifedha.',
    bySource: 'Mapato kwa chanzo', expByCat: 'Matumizi kwa kundi', addAccount: 'Ongeza akaunti', newBudget: 'Bajeti mpya', planName: 'Mpango (hiari)',
    confirmReverse: 'Batilisha muamala huu? Muamala wa kurekebisha utaandikwa.',
  },
};
export const makeT = (l: string) => (k: string) => dict[l]?.[k] ?? dict.en[k] ?? k;
export const fmt = (v: any, l: string) => new Intl.NumberFormat(l === 'sw' ? 'sw-TZ' : 'en-TZ', { maximumFractionDigits: 2 }).format(Number(v || 0));
