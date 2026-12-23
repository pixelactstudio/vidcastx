import { errorPage, pickerPage } from "@server/lti/html";
import { describe, expect, it } from "vitest";

const video = { id: "vid_1", title: 'A "tide" <table>', duration: 4804.4, thumbnailUrl: null };
const picker = { session: "s", query: "", videos: [video], total: 1 };

describe("the picker page", () => {
  it("lists a video with its length and an Add button named after it, escaped", () => {
    const html = pickerPage(picker);
    expect(html).toContain("A &quot;tide&quot; &lt;table&gt;");
    expect(html).toContain('<span class="time">1:20:04</span>');
    expect(html).toContain('aria-label="Add A &quot;tide&quot; &lt;table&gt;"');
    expect(html).toContain("<p>1 video</p>");
    expect(html).not.toContain("<img");
  });

  it("shows the picture when there is one", () => {
    const html = pickerPage({ ...picker, videos: [{ ...video, thumbnailUrl: "https://api.test/t.jpg?a=1&b=2" }] });
    expect(html).toContain('<img class="picture" src="https://api.test/t.jpg?a=1&amp;b=2" alt=""');
  });

  it("says how many are left out", () => {
    expect(pickerPage({ ...picker, total: 208 })).toContain("The 1 newest of 208 videos. Search to find an older one.");
  });

  it("tells an empty search apart from an empty library", () => {
    expect(pickerPage({ ...picker, videos: [], total: 0, query: "walrus" })).toContain("No ready video matches");
    expect(pickerPage({ ...picker, videos: [], total: 0 })).toContain("No ready videos yet");
  });
});

describe("the error page", () => {
  it("ends the message with one full stop", () => {
    expect(errorPage("This video is no longer available")).toContain("<p>This video is no longer available.</p>");
    expect(errorPage("Start again from the course.")).toContain("<p>Start again from the course.</p>");
  });
});
