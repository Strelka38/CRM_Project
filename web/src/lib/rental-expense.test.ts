import assert from "node:assert/strict";
import {
  EMPLOYEE_EXPENSE_NAME,
  EMPLOYEE_RENTAL_EXPENSE_NAME,
  employeeCompensationComment,
  employeeCompensationExpenseName,
  employeeRentalComment,
  employeeRentalExpenseName,
} from "./rental-expense";

assert.equal(employeeRentalExpenseName(""), EMPLOYEE_RENTAL_EXPENSE_NAME);
assert.equal(employeeRentalExpenseName("   "), EMPLOYEE_RENTAL_EXPENSE_NAME);
assert.equal(
  employeeRentalExpenseName("Колонки JBL"),
  "Аренда сотрудника · Колонки JBL",
);
assert.equal(employeeRentalComment(EMPLOYEE_RENTAL_EXPENSE_NAME), "");
assert.equal(employeeRentalComment("Аренда сотрудника · Колонки JBL"), "Колонки JBL");
assert.equal(employeeRentalComment("Колонки JBL"), "Колонки JBL");
assert.equal(employeeRentalComment(""), "");
assert.equal(employeeRentalComment(null), "");
assert.equal(employeeCompensationExpenseName(""), EMPLOYEE_EXPENSE_NAME);
assert.equal(
  employeeCompensationExpenseName("бензин до площадки"),
  "Расход сотрудника · бензин до площадки",
);
assert.equal(
  employeeCompensationComment("Расход сотрудника · бензин до площадки"),
  "бензин до площадки",
);
assert.equal(employeeCompensationComment(EMPLOYEE_EXPENSE_NAME), "");
