import { prisma } from './db';

const EXPENSE: Record<string, string[]> = {
  Housing: ['Rent', 'Mortgage', 'Repairs', 'Electricity', 'Water', 'Furniture'],
  Food: ['Groceries', 'Meals', 'Drinking water'],
  Transport: ['Fuel', 'Fare', 'Vehicle maintenance', 'Parking'],
  Health: ['Medical care', 'Medicine', 'Insurance', 'Wellness'],
  Education: ['Fees', 'Books', 'Courses', 'Training'],
  Family: ['Dependants', 'Childcare', 'Family support', 'Gifts'],
  Communication: ['Internet', 'Airtime', 'Devices', 'Subscriptions'],
  Personal: ['Clothing', 'Grooming', 'Personal care'],
  Business: ['Stock', 'Salaries', 'Business rent', 'Utilities', 'Marketing', 'Operations'],
  Community: ['Charity', 'Religious giving', 'Community support'],
  Lifestyle: ['Entertainment', 'Travel', 'Hobbies', 'Sports'],
  Other: ['Other expense'],
};
const INCOME = ['Salary', 'Business', 'Rent', 'Farming', 'Transport', 'Freelance', 'Investment'];

export async function seedWorkspace(workspaceId: string) {
  const cats: any[] = [];
  for (const [g, items] of Object.entries(EXPENSE))
    for (const name of items) cats.push({ workspaceId, name, groupName: g, type: 'expense' });
  for (const name of INCOME) cats.push({ workspaceId, name, groupName: 'Income', type: 'income' });
  cats.push({ workspaceId, name: 'Other income', groupName: 'Income', type: 'income', isSystem: true });
  await prisma.category.createMany({ data: cats });
  await prisma.incomeSource.createMany({
    data: INCOME.map((name) => ({ workspaceId, name, sourceType: name.toLowerCase() })),
  });
}
