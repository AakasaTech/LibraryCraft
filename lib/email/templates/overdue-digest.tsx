import { Body, Button, Container, Head, Heading, Html, Preview, Section, Text } from "@react-email/components";
import { formatDay } from "@/lib/lending/overdue";

type Props = {
  libraryName: string;
  loansUrl: string;
  loans: { title: string; borrower: string; dueAt: Date; daysOverdue: number }[];
};

export function OverdueDigestEmail({ libraryName, loansUrl, loans }: Props) {
  const count = loans.length === 1 ? "1 book is" : `${loans.length} books are`;
  return (
    <Html lang="en">
      <Head />
      <Preview>{`${count} overdue in ${libraryName}`}</Preview>
      <Body style={{ fontFamily: "system-ui, sans-serif", backgroundColor: "#ffffff", color: "#171717" }}>
        <Container style={{ maxWidth: 480, padding: 16 }}>
          <Heading as="h1" style={{ fontSize: 20 }}>
            {count} overdue
          </Heading>
          <Text>These loans from {libraryName} are past their due date:</Text>
          <Section>
            {loans.map((loan, i) => (
              <Text key={i} style={{ margin: "0 0 8px" }}>
                <strong>{loan.title}</strong> with {loan.borrower}, due {formatDay(loan.dueAt)} ({loan.daysOverdue}{" "}
                {loan.daysOverdue === 1 ? "day" : "days"} overdue)
              </Text>
            ))}
          </Section>
          <Button
            href={loansUrl}
            style={{ backgroundColor: "#171717", color: "#ffffff", padding: "12px 16px", borderRadius: 8, fontWeight: 600 }}
          >
            Open your loans
          </Button>
          <Text style={{ fontSize: 12, color: "#737373" }}>
            From the Loans page you can send each borrower a friendly reminder by WhatsApp or email.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
