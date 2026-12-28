export async function GET(): Promise<Response> {
  const configured = Boolean(process.env.GROQ_API_KEY?.trim());
  return new Response(
    JSON.stringify({
      ok: true,
      model: "heart",
      configured,
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
      },
    },
  );
}
