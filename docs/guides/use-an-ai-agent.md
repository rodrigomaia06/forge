# Use an AI agent with your data

Forge can export your data as a file that an AI agent, such as Claude, ChatGPT or a coding agent, can read and write. You can ask about your training, get a routine written for you, or fix many workouts at once.

Forge has no AI in it and sends nothing by itself. When you give a file to an agent, the company behind it receives what is in the file. Export only what the question needs. Your settings, with your body weight, are always included.

## Which file to use

| You want to | Use | What the import does |
| --- | --- | --- |
| Ask about your training | **Export data** | Nothing to import |
| Add routines, plans or past workouts | A new `.forge` file | Adds them and keeps what you have |
| Change one routine, plan or workout | **Share** on that item | Shows the changes and asks first |
| Change many records, or delete some | A `.sqlite` backup | Replaces everything in Forge |

## Ask about your training

1. Open **Settings → Backup & export → Export data**.
2. Choose what to include, such as only **Workouts**.
3. Send the `.forge` file to the agent. If it refuses the file, rename it to end in `.json`.
4. Add a link to this page and ask your question.

> This is my workout history from Forge. The format is explained at https://github.com/rodrigomaia06/forge/blob/main/docs/guides/use-an-ai-agent.md. Which exercises have not gone up in the last 8 weeks?

## Add a routine, a plan or past workouts

1. Ask the agent for a `.forge` file and give it the link to this page.

   > Read https://github.com/rodrigomaia06/forge/blob/main/docs/guides/use-an-ai-agent.md and write me a Forge file with a 3-day plan for dumbbells only. Name it `plan.forge`.
2. Save the file on your phone. Its name must end in `.forge`.
3. Open **Settings → Backup & export → Import data** and choose it.
4. Check the list and import.

Nothing you already have is changed. If a routine has the same name as one of yours, the new one gets a number, such as "Push 2".

## Change something you already have

1. Share the item as a file. For a routine or a plan, open its menu in **Plans** and tap **Share**. For a workout, open it in **History**, then **Share workout → Share Forge file**.
2. Ask the agent for the change, and to return the whole file with the same name inside.
3. Import the file. Forge lists the changes, and you choose **Update**, **Keep both** or **Skip**.

A file from **Export data** can't do this: Forge keeps its own copy of every record it already has.

## Change many records at once

This needs an agent that can run code on files. The restore replaces all your data, so don't log a workout between steps 1 and 4.

1. In **Settings → Backup & export**, tap **Back up now**. Then open **Manage backups** and download that backup.
2. Keep that file as it is, and give the agent a copy.
3. Ask for the change and for a list of what changed. Read the list.
4. In **Manage backups**, tap **Restore from file** and choose the new file.

Forge saves your current data as a "Before restore" backup first. If the result is wrong, restore that one.

---

# For the agent

Everything below describes the files. Follow it exactly: Forge checks the outer structure of a file, but not every value.

## The `.forge` file

It is JSON in UTF-8. Every key in this example is required, including the empty lists. This file adds one routine:

```json
{
  "format": "forge-data",
  "version": 1,
  "exportedAt": "2027-01-01T10:00:00.000Z",
  "settings": {
    "workoutTypes": [],
    "dailyMeasurementDefinitions": [],
    "dailyMeasurementEntries": []
  },
  "plans": {
    "plans": [],
    "standaloneRoutines": [
      {
        "name": "Upper body A",
        "type": "Strength",
        "note": "Rest 2 minutes on the bench press.",
        "createdAt": 1798797600000,
        "updatedAt": 1798797600000,
        "exercises": [
          {
            "exerciseId": "barbell-bench-press",
            "name": "Barbell Bench Press",
            "sets": [
              {
                "weight": "60",
                "reps": "",
                "plannedTargets": [
                  { "id": "bench-1", "kind": "reps", "unit": "count", "minValue": 6, "maxValue": 8 }
                ]
              },
              {
                "weight": "60",
                "reps": "",
                "plannedTargets": [
                  { "id": "bench-2", "kind": "reps", "unit": "count", "minValue": 6, "maxValue": 8 }
                ]
              }
            ]
          },
          {
            "exerciseId": "plank",
            "name": "Plank",
            "sets": [
              {
                "weight": "",
                "reps": "",
                "plannedTargets": [
                  { "id": "plank-1", "kind": "duration", "unit": "sec", "minValue": 45, "maxValue": 60 }
                ]
              }
            ]
          }
        ]
      }
    ]
  },
  "workouts": { "activeWorkout": null, "completedWorkouts": [] },
  "customExercises": []
}
```

- **Plans:** put `{ "name", "description", "createdAt", "updatedAt", "routines": [...] }` in `plans.plans`. Its routines have the same shape as above.
- **Ids:** leave out `id` on new plans, routines, workouts, exercises and sets, and Forge creates them. Keep every `id` that is already in a file. Entries in `plannedTargets` and `measurements` need an `id` that is unique in the file.
- **Times** are milliseconds since 1970.
- **`type`** is one of Strength, Calisthenics, Cardio, Mobility, Functional, Olympic weightlifting, Plyometrics, Court sport, Field sport or Martial arts, or a type the user created.

## Exercises

Use the `id` and the English `name` from [the exercise catalogue](https://raw.githubusercontent.com/rodrigomaia06/forge/main/src/data/catalog/forge_exercise_catalog_v3_flat.json), under `exercises`. Don't guess an id. An exercise with an unknown id imports without animation or muscles.

The user's own exercises are in `customExercises` of their export. To use one in a new file, copy its whole record there and use its `id` as `exerciseId`.

Each exercise has a `trackingType`, which says what a set records:

| `trackingType` | Kinds |
| --- | --- |
| `weight-reps` | `weight`, `reps` |
| `bodyweight-reps`, `reps-only` | `reps` |
| `weighted-bodyweight`, `assisted-bodyweight` | `addedWeight`, `reps` |
| `duration` | `duration` |
| `duration-weight` | `duration`, `weight` |
| `distance` | `distance` |
| `distance-duration` | `distance`, `duration` |
| `weight-distance` | `weight`, `distance` |
| `weighted-bodyweight-duration`, `assisted-bodyweight-duration` | `addedWeight`, `duration` |

## Units

Values are always metric in the file, whatever the app shows. Convert pounds and miles before writing them.

| `kind` | `unit` |
| --- | --- |
| `weight`, `addedWeight` | `kg` |
| `reps` | `count` |
| `duration` | `sec` |
| `distance` | `km` |
| `rpe` | `rpe` |

## Workouts

Past workouts go in `workouts.completedWorkouts`:

```json
{
  "name": "Easy run",
  "type": "Cardio",
  "startedAt": 1798790400000,
  "completedAt": 1798792200000,
  "durationSeconds": 1800,
  "note": "",
  "exercises": [
    {
      "exerciseId": "running",
      "name": "Running",
      "sets": [
        {
          "weight": "",
          "reps": "",
          "completed": true,
          "measurements": [
            { "id": "run-1", "kind": "distance", "unit": "km", "value": 5 },
            { "id": "run-2", "kind": "duration", "unit": "sec", "value": 1800 }
          ]
        }
      ]
    }
  ]
}
```

- `measurements` holds what was recorded. `weight` and `reps` are text copies of the same values, such as `"60"` and `"8"`, or `""`. When a set has both, Forge reads `measurements`, so change the two together.
- `completed` must be `true` for a set to count.
- `tag` is optional: `Warm Up`, `Drop Set`, `Failure` or `Back-Off`. Warm-up sets don't count in the progress charts.

## Changing a shared item

A shared file has a `share` block. Keep it, and keep the item's `name`, because Forge finds the original by name. For a workout, keep the day of `startedAt` too. Return the whole file, not only the part that changed.

## The `.sqlite` backup

Work on a copy. Each record is JSON in `value_json`, with the shapes above.

| Table | Columns besides `id` and `value_json` |
| --- | --- |
| `workouts` | `is_active`, `started_at`, `completed_at` |
| `routines` | `plan_id`, `position` |
| `plans` | `position` |
| `custom_exercises` | `archived` |
| `workout_types` | `archived`, `position` |
| `preferences` | One row, with the settings and body measurements |

- When a value is in a column and in `value_json`, change both: `id`, `startedAt` and `started_at`, `completedAt` and `completed_at`, `planId` and `plan_id`.
- A plan's routines are rows in `routines`, not part of the plan's JSON.
- Leave the other tables and the table structure alone. `set_measurements` and `set_targets` are empty: sets are inside the workout.
- Don't touch the row with `is_active = 1`. It is the workout in progress.
- Parse and write the JSON with a JSON library, not by replacing text.
- At the end run `PRAGMA foreign_key_check`, `PRAGMA wal_checkpoint(TRUNCATE)`, `PRAGMA journal_mode = DELETE` and `PRAGMA integrity_check`, which must return `ok`. Return one `.sqlite` file.
- Tell the user which records changed, with the old and new values.
