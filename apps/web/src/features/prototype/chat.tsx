import { ChatHeader, MessageFrame } from "./chat-primitives";
import { ChatPane } from "./chat-pane";
import { Input } from "@/components/ui/input";
import { ProfileAvatar } from "@/components/profile-avatar";
import { OrbAvatar } from "@/components/orb-icon";
import { Button } from "@/components/ui/button";
import { SidePanel } from "@/components/layout/side-panel";
import { Phone, Star, Users, Search } from "lucide-react";
import { useState } from "react";
import { DemoEditor } from "./editor";
import { id, type Message } from "./model";
import { useDemo } from "./store";

export default function DemoChat({
  conversationId,
  onCall,
  askOrb,
}: {
  conversationId: string;
  onCall: () => void;
  askOrb: (text: string) => void;
}) {
  const { data, setData } = useDemo();
  const conversation = data.conversations.find(
    (item) => item.id === conversationId,
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState("");
  const [thread, setThread] = useState<string | null>(null);
  const [panel, setPanel] = useState<"members" | "stars" | null>(null);
  if (!conversation) return <p>Choose a conversation from the sidebar.</p>;
  const patch = (messages: Message[]) =>
    setData((current) => ({
      ...current,
      conversations: current.conversations.map((item) =>
        item.id === conversation.id ? { ...item, messages } : item,
      ),
    }));
  const send = (html: string, text: string, parent?: string) => {
    const messageId = id();
    const messages: Message[] = [
      ...conversation.messages,
      {
        id: messageId,
        author: "maya",
        html,
        time: new Date().toISOString(),
        parent,
      },
    ];
    if (text.toLowerCase().includes("@orb")) {
      messages.push({
        id: id(),
        author: "orb",
        html: "<p>I can turn this discussion into a ticket using the onboarding brief. This is a scripted demo reply. Use Review with Orb to approve a proposed action.</p>",
        time: new Date().toISOString(),
        parent: parent ?? messageId,
      });
      setThread(parent ?? messageId);
    }
    patch(messages);
  };
  const renderMessage = (message: Message) => {
    const person = data.people.find((item) => item.id === message.author);
    return (
      <article
        key={message.id}
        className={`demo-message-row ${message.parent ? "demo-thread-reply" : ""}`}
        tabIndex={0}
        aria-label={`Open thread for ${person?.name ?? "Orb"} message`}
        onClick={(event) => {
          if (!(event.target as Element).closest("button, a, input, textarea"))
            setThread(message.parent ?? message.id);
        }}
        onKeyDown={(event) => {
          if (
            event.target === event.currentTarget &&
            (event.key === "Enter" || event.key === " ")
          ) {
            event.preventDefault();
            setThread(message.parent ?? message.id);
          }
        }}
      >
        <MessageFrame
          avatar={person ? <ProfileAvatar {...person} /> : <OrbAvatar />}
          name={person?.name ?? "Orb"}
          metadata={
            <>
              <time className="type-caption text-muted-foreground">
                {new Date(message.time).toLocaleTimeString([], {
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </time>
              {message.parent && (
                <span className="type-caption text-muted-foreground">
                  Thread reply
                </span>
              )}
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={message.starred ? "Unstar message" : "Star message"}
                onClick={() =>
                  patch(
                    conversation.messages.map((item) =>
                      item.id === message.id
                        ? { ...item, starred: !item.starred }
                        : item,
                    ),
                  )
                }
              >
                <Star
                  className={
                    message.starred ? "fill-current text-amber-500" : ""
                  }
                />
              </Button>
            </>
          }
        >
          <button
            className="block w-full text-left"
            onClick={() => setThread(message.parent || message.id)}
          >
            <div
              className="demo-rich"
              dangerouslySetInnerHTML={{ __html: message.html }}
            />
          </button>
          {message.author === "orb" && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setThread(null);
                askOrb("Create a ticket from this Team discussion");
              }}
            >
              Review with Orb
            </Button>
          )}
          {conversation.messages.some((item) => item.parent === message.id) && (
            <button
              className="type-caption mt-1 text-muted-foreground"
              onClick={() => setThread(message.id)}
            >
              {
                conversation.messages.filter(
                  (item) => item.parent === message.id,
                ).length
              }{" "}
              {conversation.messages.filter(
                (item) => item.parent === message.id,
              ).length === 1
                ? "reply"
                : "replies"}
            </button>
          )}
        </MessageFrame>
      </article>
    );
  };
  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <ChatHeader
        avatar={<Users className="size-5" />}
        title={conversation.name}
        subtitle={
          conversation.team
            ? `${conversation.members.length} members`
            : "Online · demo presence"
        }
        actions={
          <>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Search this conversation"
              onClick={() => {
                setSearchOpen(!searchOpen);
                setTerm("");
              }}
            >
              <Search />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Start voice call"
              onClick={onCall}
            >
              <Phone />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Starred messages"
              onClick={() => setPanel("stars")}
            >
              <Star />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Members and settings"
              onClick={() => setPanel("members")}
            >
              <Users />
            </Button>
          </>
        }
      />
      {searchOpen && (
        <form
          className="flex gap-2 border-b px-5 py-2"
          onSubmit={(event) => {
            event.preventDefault();
            setTerm(query);
          }}
        >
          <Input
            aria-label="Search conversation"
            placeholder="Search this conversation"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <Button variant="outline" type="submit">
            Search
          </Button>
        </form>
      )}
      <div className="demo-chat-body">
        <div className="demo-chat-primary">
          <div
            className="min-h-0 flex-1 overflow-y-auto p-4"
            role="log"
            aria-label="Message history"
          >
            <div className="my-3 flex items-center gap-3 text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              <span className="type-caption">Today</span>
              <span className="h-px flex-1 bg-border" />
            </div>
            {conversation.messages
              .filter(
                (message) =>
                  !term ||
                  message.html.toLowerCase().includes(term.toLowerCase()),
              )
              .map((message) => renderMessage(message))}
          </div>
          <div className="p-4">
            <DemoEditor
              key={conversation.id}
              label="Write a message"
              onSend={(html, text) => send(html, text)}
            />
          </div>
        </div>
        {thread && (
          <ChatPane title="Thread" onClose={() => setThread(null)}>
            <div className="flex min-h-0 flex-1 flex-col p-3">
              <div className="flex-1 overflow-y-auto">
                {conversation.messages
                  .filter(
                    (message) =>
                      message.id === thread || message.parent === thread,
                  )
                  .map((message) => renderMessage(message))}
              </div>
              <DemoEditor
                key={thread}
                label="Reply in thread"
                onSend={(html, text) => send(html, text, thread ?? undefined)}
              />
            </div>
          </ChatPane>
        )}
      </div>
      <SidePanel
        id="demo-chat-options"
        title={panel === "stars" ? "Starred messages" : "Members & settings"}
        open={!!panel}
        onOpenChange={(open) => {
          if (!open) setPanel(null);
        }}
        width="25rem"
      >
        <div className="space-y-4 p-4">
          {panel === "stars" ? (
            <>
              {conversation.messages
                .filter((message) => message.starred)
                .map((message) => renderMessage(message))}
              {!conversation.messages.some((message) => message.starred) && (
                <p className="text-muted-foreground">
                  Star a message to find it here.
                </p>
              )}
            </>
          ) : (
            <>
              {conversation.team && (
                <label className="grid gap-2">
                  Team name
                  <Input
                    aria-label="Team name"
                    value={conversation.name}
                    onChange={(event) =>
                      setData((current) => ({
                        ...current,
                        conversations: current.conversations.map((item) =>
                          item.id === conversation.id
                            ? { ...item, name: event.target.value }
                            : item,
                        ),
                      }))
                    }
                  />
                </label>
              )}
              {conversation.members.map((member, index) => {
                const person = data.people.find((item) => item.id === member);
                return (
                  person && (
                    <div key={member} className="flex items-center gap-2">
                      <ProfileAvatar {...person} />
                      <div className="min-w-0 flex-1">
                        <p>{person.name}</p>
                        <p className="type-caption truncate text-muted-foreground">
                          {person.email}
                        </p>
                      </div>
                      <span className="type-caption">
                        {index === 0 ? "Admin" : "Member"}
                      </span>
                      {index > 0 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setData((current) => ({
                              ...current,
                              conversations: current.conversations.map(
                                (item) =>
                                  item.id === conversation.id
                                    ? {
                                        ...item,
                                        members: item.members.filter(
                                          (value) => value !== member,
                                        ),
                                      }
                                    : item,
                              ),
                            }))
                          }
                        >
                          Remove
                        </Button>
                      )}
                    </div>
                  )
                );
              })}
              {data.people
                .filter((person) => !conversation.members.includes(person.id))
                .map((person) => (
                  <Button
                    key={person.id}
                    variant="outline"
                    onClick={() =>
                      setData((current) => ({
                        ...current,
                        conversations: current.conversations.map((item) =>
                          item.id === conversation.id
                            ? { ...item, members: [...item.members, person.id] }
                            : item,
                        ),
                      }))
                    }
                  >
                    Add {person.name}
                  </Button>
                ))}
            </>
          )}
        </div>
      </SidePanel>
    </section>
  );
}
