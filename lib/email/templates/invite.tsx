import { Body, Button, Container, Head, Heading, Html, Preview, Text } from "@react-email/components";

export function InviteEmail({ libraryName, inviter, role, url }: { libraryName: string; inviter: string; role: string; url: string }) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{`${inviter} invited you to ${libraryName}`}</Preview>
      <Body style={{ fontFamily: "system-ui, sans-serif", backgroundColor: "#ffffff", color: "#171717" }}>
        <Container style={{ maxWidth: 480, padding: 16 }}>
          <Heading as="h1" style={{ fontSize: 20 }}>
            Join {libraryName} on LibraryCraft
          </Heading>
          <Text>
            {inviter} invited you to {libraryName} as {role}. The link works for 7 days, and only for this email address.
          </Text>
          <Button href={url} style={{ backgroundColor: "#171717", color: "#ffffff", padding: "12px 16px", borderRadius: 8, fontWeight: 600 }}>
            View invitation
          </Button>
        </Container>
      </Body>
    </Html>
  );
}
