// tour.js - the guided walk-through. Each step is a few real commands; "Run" types them into the terminal for you.
export const TOUR = [
  {
    title: 'Create a repository',
    why: 'A minigit repository is just a hidden .minigit folder inside your project.',
    commands: ['minigit init', 'ls -a'],
  },
  {
    title: 'Save a first snapshot',
    why: 'Staging chooses what goes in. A commit records it under a SHA-256 name.',
    commands: ['echo "Hello, history" > notes.txt', 'minigit status', 'minigit add notes.txt', 'minigit commit -m "First note"'],
  },
  {
    title: 'Branch and change something',
    why: 'A branch is a movable label on a commit. Work here does not touch main.',
    commands: ['minigit checkout -b idea', 'echo "A second line" >> notes.txt', 'minigit diff', 'minigit add notes.txt', 'minigit commit -m "Extend the note"'],
  },
  {
    title: 'Meanwhile, change main',
    why: 'Now the two histories drift apart, the way a team\'s work does.',
    commands: ['minigit checkout main', 'echo "buy milk" > todo.txt', 'minigit add todo.txt', 'minigit commit -m "Add a to-do list"'],
  },
  {
    title: 'Merge them back together',
    why: 'The branches touched different files, so minigit joins them with a three-way merge.',
    commands: ['minigit merge idea', 'minigit log --oneline --all'],
  },
  {
    title: 'Cause a merge conflict',
    why: 'Two branches change the same line. minigit stops and marks both versions in the file.',
    commands: [
      'minigit checkout -b left', 'echo "left wins" > clash.txt', 'minigit add clash.txt', 'minigit commit -m "Left version"',
      'minigit checkout main', 'echo "main wins" > clash.txt', 'minigit add clash.txt', 'minigit commit -m "Main version"',
      'minigit merge left', 'cat clash.txt',
    ],
  },
  {
    title: 'Resolve it',
    why: 'Pick the final text, stage it, and commit. The merge commit has two parents.',
    commands: ['echo "both agree" > clash.txt', 'minigit add clash.txt', 'minigit commit -m "Resolve the clash"'],
  },
  {
    title: 'Check the object store',
    why: 'fsck re-reads every object and verifies its hash. gc shows what could be deleted.',
    commands: ['minigit fsck', 'minigit gc --dry-run'],
  },
];
