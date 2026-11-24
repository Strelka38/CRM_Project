/** Default title of an employee rental row on QuoteExtraExpense. */
export const EMPLOYEE_RENTAL_EXPENSE_NAME = "Аренда сотрудника";

/** Default title of an employee expense row on QuoteExtraExpense. */
export const EMPLOYEE_EXPENSE_NAME = "Расход сотрудника";

const COMMENT_MARK = " · ";

/**
 * QuoteExtraExpense has no note column. The comment is stored in `name`:
 * empty comment keeps the default title, otherwise «title · …».
 */
function labeledExpenseName(base: string, comment: string): string {
  const text = comment.trim().slice(0, 500);
  if (!text || text === base) return base;
  const prefix = `${base}${COMMENT_MARK}`;
  if (text.startsWith(prefix)) return text.slice(0, prefix.length + 500);
  return `${prefix}${text}`;
}

function labeledExpenseComment(base: string, name: string | null | undefined): string {
  const value = (name ?? "").trim();
  if (!value || value === base) return "";
  const prefix = `${base}${COMMENT_MARK}`;
  if (value.startsWith(prefix)) return value.slice(prefix.length).trim();
  return value;
}

export function employeeRentalExpenseName(comment: string): string {
  return labeledExpenseName(EMPLOYEE_RENTAL_EXPENSE_NAME, comment);
}

export function employeeRentalComment(name: string | null | undefined): string {
  return labeledExpenseComment(EMPLOYEE_RENTAL_EXPENSE_NAME, name);
}

export function employeeCompensationExpenseName(comment: string): string {
  return labeledExpenseName(EMPLOYEE_EXPENSE_NAME, comment);
}

export function employeeCompensationComment(name: string | null | undefined): string {
  return labeledExpenseComment(EMPLOYEE_EXPENSE_NAME, name);
}
