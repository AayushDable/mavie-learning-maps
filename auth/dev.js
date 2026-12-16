// The one developer account, named by DEV_USERNAME in .env. It is not a role, so admins cannot grant it.
export const isDev = user => !!user && !!process.env.DEV_USERNAME && user.username === process.env.DEV_USERNAME.trim().toLowerCase();
