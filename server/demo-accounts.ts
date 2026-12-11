export const demoAdministrator = { role: 'admin', email: 'admin@afterhours.test', password: 'afterhours-admin' } as const;
export const demoCustomer = { role: 'customer', email: 'demo@afterhours.test', password: 'afterhours-demo' } as const;
export const demoAccounts = [demoAdministrator, demoCustomer] as const;
