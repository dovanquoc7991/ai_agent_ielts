import React, { useMemo } from "react";
import AudioScriptPlayer, { ScriptSegment } from "./AudioScriptPlayer";

/**
 * Parse audio script có timestamp (M:SS) hoặc (MM:SS)
 */
const parseAudioScript = (rawText: string): ScriptSegment[] => {
    const regex = /\((\d{1,2}):(\d{2})\)/g;
    const segments: ScriptSegment[] = [];

    const matches: RegExpExecArray[] = [];
    let match;
    while ((match = regex.exec(rawText)) !== null) {
        matches.push(match);
    }

    for (let i = 0; i < matches.length; i++) {
        const current = matches[i];
        const minutes = parseInt(current[1], 10);
        const seconds = parseInt(current[2], 10);
        const start = minutes * 60 + seconds;

        const textStart = current.index! + current[0].length;
        const textEnd =
            i < matches.length - 1 ? matches[i + 1].index! : rawText.length;

        const text = rawText.substring(textStart, textEnd).trim();

        if (text) {
            segments.push({
                start,
                text: text.replace(/\s+/g, " ").trim(),
            });
        }
    }

    return segments;
};

const DemoAudioScript: React.FC = () => {
    const audioUrl =
        "https://huy-nguyen-ielts.com/public/uploads/1767017888_06-BridgetoBrisbaneFunRun.mp3";

    const rawScript = `(0:00) Section 2. You will hear a coordinator talking to volunteer helpers before a race involving a large (0:09) number of people. First you have some time to look at questions 11 to 14 on page 3. Now listen (0:48) carefully and answer questions 11 to 14. Thank you for all volunteering to help us with the (0:59) Bridge to Brisbane Fun Run.
The purpose of this meeting is to give you some information about your (1:04) duties on race day. Some of you are asking about where you can park on the day. Unfortunately, (1:10) some of the usual places, down by the river for example, will be out of bounds because we'll need (1:15) extra space for emergency vehicles.
Probably the best option is the Jack Grey Sportsfield in Barker (1:22) Street. Although the closest parking lot is the Metro Shopping Complex, I would advise you not to (1:27) park there as they tend to tow away people who aren't customers. At the start line, most of you will be (1:33) checking that runners have the necessary gear, especially their electronic timing chip, the race (1:38) number and the identity wristband.
Make sure that the number is attached to the front of the running (1:44) shirt or singlet, not the back. The timing chip, which records the runner's time, needs to be clipped (1:50) onto one of their shoes and check that they are wearing their wristband. Some of you will be (1:56) responsible for organising the starting groups.
It's very important that runners start in a particular (2:01) order. There is a system of colour codes. The red group are walkers and people with baby strollers.
(2:08) The purple group are runners that expect to finish in at less than one hour and the yellow group are (2:13) our elite athletes. We'd like them to start the race and we'd like the other groups to follow (2:18) after that, with the red group and the strollers at the very back. This is for their own safety.
(2:24) Now, we are still short on volunteers for the race day, so if you have any friends or family members (2:30) who might be interested, please let us know. We're probably okay for people to help with the start, (2:35) but we'll still desperately need volunteers along the race course to distribute water bottles to the (2:40) runners. A few of you have offered to help with first aid, but the good people of St John's (2:45) Ambulance have donated their services, so that won't be necessary.
Before you hear the rest of (2:54) the talk, you have some time to look at questions 15 to 20 on page 4. Now, listen and answer questions (3:32) 15 to 20. Now, I'll show you the layout of the race village, which is where the race ends. Can (3:43) you all see the map? If you look at the bottom right hand side, you'll see where the runners (3:48) enter the village, next to the corporate catering section.
As you continue along the course, you'll (3:53) see the stage on your right. That's where the winners will receive their medals. Now, can you all (4:00) see the finish line near the centre? After they finish the race, the runners can take one of two (4:05) paths, it doesn't matter which one, to get their finishes t-shirts from the t-shirt stand at the end (4:11) of those paths.
Many of you will be stationed there at the end of the race. After they finish, the (4:17) runners will also want their belongings, and all bags are kept in the building on Bowen Road. It's (4:22) quite close to the exit, in the top left hand corner of your map.
Now, some of you will have an (4:27) important role, working in the information centre. That's the building in the centre of the map, not (4:33) far from the finish line. It's just below it on your map.
And one other thing, can you all please (4:39) remind the runners to enter in the prize drawer for the new car? The entry box is between the shade (4:44) tents and the corporate catering buildings. Okay, let's see now, what else do I need to point out? (4:50) Ah yes, the runners are always thirsty, and the main water station in the village is just beside (4:56) the third exit, through to Gregory Terrace. Can you see it there, to the left of the corporate (5:01) catering area? So everyone, please direct the race finishers there, to get their free bottled water.
(5:10) That is the end of section two. You now have half a minute to check your answers. (5:15) Now turn to section three, on page five.
`;

    const scriptData = useMemo(() => parseAudioScript(rawScript), []);

    return (
        <div className="min-h-screen bg-slate-50 py-10">
            <div className="mx-auto max-w-5xl px-4">
                {/* Header */}
                <div className="mb-6">
                    <h1 className="text-2xl font-semibold text-slate-800">
                        🎧 Listening Practice
                    </h1>
                    <p className="mt-1 text-sm text-slate-500">
                        Section 2 · Follow the audio and transcript
                    </p>
                </div>

                {/* Player Card */}
                <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                    <AudioScriptPlayer
                        audioUrl={audioUrl}
                        script={scriptData}
                        height={520}
                    />
                </div>
            </div>
        </div>
    );
};

export default DemoAudioScript;
