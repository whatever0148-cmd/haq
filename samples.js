// Made-up cases for the demo and the tests. No real people.
export const SAMPLES = [
  {
    id: "driver-7y",
    title: "SAMPLE: delivery driver, 7 years 9 months, laid off with short notice",
    input: { startDate: "2019-03-01", endDate: "2026-11-30", basicMonthly: 2000, totalMonthly: 3200, unusedLeaveDays: 12, unpaidSalaryAmount: 3200, noticeDays: 30, noticeServedDays: 10, noticeGivenBy: "employer", amountOwedToEmployer: 500 },
  },
  {
    id: "cleaner-11m",
    title: "SAMPLE: cleaner, 11 months, resigned",
    input: { startDate: "2026-01-05", endDate: "2026-12-04", basicMonthly: 1200, totalMonthly: 1500, unusedLeaveDays: 10, noticeDays: 30, noticeServedDays: 30, noticeGivenBy: "worker" },
  },
  {
    id: "foreman-25y",
    title: "SAMPLE: site foreman, 27 years, gratuity reaches the two-year cap",
    input: { startDate: "1999-01-01", endDate: "2026-05-31", basicMonthly: 6000, totalMonthly: 9000, unpaidAbsenceDays: 40 },
  },
];
