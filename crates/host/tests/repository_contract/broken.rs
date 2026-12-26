//! The contract's broken-state cases: stored state no valid write produces,
//! each read as an invariant failure (`RepositoryError::BrokenStoredState`,
//! Storage ST-7) and each replaced through the destructive lifecycle door
//! (rust-sqlite-test-coverage 05).

use host::{
    AggregateInput, AggregateLoad, CommitResult, LoadedAggregate, ReplaceResult, RepositoryError,
    SpaceChange, SpaceRepository,
};

use super::*;

fn is_broken<T: std::fmt::Debug>(answer: &Result<T, RepositoryError>) -> bool {
    matches!(answer, Err(RepositoryError::BrokenStoredState(_)))
}

fn replacing_with(replacement: &SpaceSnapshot) -> AggregateInput {
    AggregateInput {
        meta_space_id: id(SPACE_ID),
        spaces: vec![replacement.clone()],
    }
}

async fn replaces_broken_state<H: Harness>(harness: &mut H, state: BrokenState) -> Ran {
    let expected = harness
        .arrange_broken_state(state, id(SPACE_ID), id(OTHER_SPACE_ID))
        .await?;
    let store = harness.store().as_ref();
    let replacement = space(SPACE_ID, "Replacement", &[RESOURCE_ID]);

    let loaded = store.load_aggregate().await;
    assert!(is_broken(&loaded), "{loaded:?}");
    let initialized = store
        .initialize_aggregate(replacing_with(&replacement))
        .await;
    assert!(is_broken(&initialized), "{initialized:?}");
    let replaced = store
        .replace_aggregate(replacing_with(&replacement), Some(expected))
        .await;
    assert!(
        matches!(replaced, Ok(ReplaceResult::Replaced(_))),
        "{replaced:?}"
    );
    let store = reopened(harness).await;
    assert_same!(
        H,
        store.load_aggregate().await,
        Ok(AggregateLoad::Loaded(LoadedAggregate {
            meta_space_id: id(SPACE_ID),
            spaces: vec![stored(&replacement, 0, None)],
        }))
    );
    Ok(())
}

pub async fn replaces_an_invalid_space_document<H: Harness>(harness: &mut H) -> Ran {
    replaces_broken_state(harness, BrokenState::InvalidSpaceDocument).await
}

pub async fn replaces_an_invalid_aggregate<H: Harness>(harness: &mut H) -> Ran {
    replaces_broken_state(harness, BrokenState::InvalidAggregate).await
}

/// `load_space` answers the invariant failure too, where the TypeScript
/// `loadSpace` keeps a narrower answer (ADR 0176).
pub async fn names_a_broken_document_broken_on_the_fast_path_and_load_space<H: Harness>(
    harness: &mut H,
) -> Ran {
    harness
        .arrange_broken_state(
            BrokenState::InvalidSpaceDocument,
            id(SPACE_ID),
            id(OTHER_SPACE_ID),
        )
        .await?;
    let store = harness.store().as_ref();
    let repaired = space(SPACE_ID, "Repaired", &[]);
    let loaded = store.load_space(id(SPACE_ID)).await;
    assert!(is_broken(&loaded), "{loaded:?}");
    let committed = store.commit(commit(vec![update(&repaired, 0)])).await;
    assert!(is_broken(&committed), "{committed:?}");
    Ok(())
}

/// Not a port: one Space failing intake does not hide the others from the
/// listing (Storage ST-7). Each is listed, by its title where its
/// document holds a string one and by its id otherwise, beside the Spaces
/// that pass, while the aggregate read fails as broken stored state.
pub async fn lists_every_space_when_one_fails_intake<H: Harness>(harness: &mut H) -> Ran {
    harness
        .arrange_broken_state(
            BrokenState::InvalidAggregate,
            id(SPACE_ID),
            id(OTHER_SPACE_ID),
        )
        .await?;
    let store = reopened(harness).await;
    let aggregate = store.load_aggregate().await;
    assert!(is_broken(&aggregate), "{aggregate:?}");
    assert_same!(
        H,
        store.list_spaces().await,
        Ok(vec![
            host::SpaceSummary {
                id: id(SPACE_ID),
                title: "Meta".to_owned(),
            },
            host::SpaceSummary {
                id: id(OTHER_SPACE_ID),
                title: "Unreferenced".to_owned(),
            },
        ]),
        "the unreferenced Space is listed beside Meta"
    );
    Ok(())
}

/// Not a port: a Space whose document has no title is listed by its id.
pub async fn lists_a_space_without_a_title_by_its_id<H: Harness>(harness: &mut H) -> Ran {
    harness
        .arrange_broken_state(
            BrokenState::InvalidSpaceDocument,
            id(SPACE_ID),
            id(OTHER_SPACE_ID),
        )
        .await?;
    let store = reopened(harness).await;
    assert_same!(
        H,
        store.list_spaces().await,
        Ok(vec![host::SpaceSummary {
            id: id(SPACE_ID),
            title: SPACE_ID.to_owned(),
        }]),
        "a Space with no title is listed by its id"
    );
    Ok(())
}

pub async fn truncates_spaces_without_a_meta_identity_only_when_none_was_expected<H: Harness>(
    harness: &mut H,
) -> Ran {
    let orphan = space(OTHER_SPACE_ID, "Orphan", &[OTHER_RESOURCE_ID]);
    seed(harness.store().as_ref(), &[&orphan]).await;
    harness.remove_meta_identity().await?;
    let store = harness.store().as_ref();
    let replacement = space(SPACE_ID, "Replacement", &[RESOURCE_ID]);

    let loaded = store.load_aggregate().await;
    assert!(is_broken(&loaded), "{loaded:?}");
    assert_same!(
        H,
        store
            .replace_aggregate(replacing_with(&replacement), Some(id(OTHER_SPACE_ID)))
            .await,
        Ok(ReplaceResult::Conflict {
            current_meta_space_id: None
        })
    );
    let replaced = store
        .replace_aggregate(replacing_with(&replacement), None)
        .await;
    assert!(
        matches!(replaced, Ok(ReplaceResult::Replaced(_))),
        "{replaced:?}"
    );
    let store = reopened(harness).await;
    assert_same!(
        H,
        store.load_aggregate().await,
        Ok(AggregateLoad::Loaded(LoadedAggregate {
            meta_space_id: id(SPACE_ID),
            spaces: vec![stored(&replacement, 0, None)],
        }))
    );
    Ok(())
}

pub async fn fails_a_stored_revision_that_is_not_canonical<H: Harness>(harness: &mut H) -> Ran {
    seed(
        harness.store().as_ref(),
        &[&space(SPACE_ID, "One", &[RESOURCE_ID])],
    )
    .await;
    harness.write_raw_revision(id(SPACE_ID), "01", None).await?;
    let loaded = harness.store().load_aggregate().await;
    assert!(is_broken(&loaded), "{loaded:?}");
    Ok(())
}

pub async fn refuses_an_update_when_stored_spaces_have_no_meta_identity<H: Harness>(
    harness: &mut H,
) -> Ran {
    let first = space(SPACE_ID, "One", &[RESOURCE_ID]);
    seed(harness.store().as_ref(), &[&first]).await;
    harness.remove_meta_identity().await?;
    let store = harness.store().as_ref();
    assert_same!(
        H,
        commit_update(store, &retitled(&first, "Changed"), 0).await,
        CommitResult::Rejected {
            message: "The repository has no Meta Space".to_owned()
        }
    );
    let store = reopened(harness).await;
    assert_same!(
        H,
        store.load_space(id(SPACE_ID)).await,
        Ok(Some(stored(&first, 0, None)))
    );
    Ok(())
}

/// An update adds one to the revision, so a Space stored at the ceiling
/// cannot be updated: the commit fails as broken stored state (Storage ST-6,
/// ST-7) and the Space stands as it was.
pub async fn refuses_to_store_a_revision_above_the_ceiling<H: Harness>(harness: &mut H) -> Ran {
    let first = space(SPACE_ID, "One", &[RESOURCE_ID]);
    seed(harness.store().as_ref(), &[&first]).await;
    harness
        .write_raw_revision(id(SPACE_ID), &CEILING.to_string(), None)
        .await?;
    let store = harness.store().as_ref();
    let committed = store
        .commit(commit(vec![update(
            &retitled(&first, "Past the ceiling"),
            CEILING,
        )]))
        .await;
    assert!(is_broken(&committed), "{committed:?}");
    let store = reopened(harness).await;
    assert_same!(
        H,
        store.load_space(id(SPACE_ID)).await,
        Ok(Some(stored(&first, CEILING, None))),
        "the Space stands at the ceiling as it was"
    );
    Ok(())
}

/// Not a port: a delete writes no next revision, so a Space stored at the
/// ceiling can still be deleted (Storage ST-6): the commit removing its last
/// reference and deleting it commits, and the Space is no longer stored.
pub async fn deletes_a_space_at_the_ceiling<H: Harness>(harness: &mut H) -> Ran {
    let meta = space_holding(
        SPACE_ID,
        "Meta",
        vec![
            resource(RESOURCE_ID, "Meta resource"),
            space_resource(SECOND_RESOURCE_ID, OTHER_SPACE_ID),
        ],
    );
    let target = target_space(OTHER_SPACE_ID, "Target", &[OTHER_RESOURCE_ID]);
    seed(harness.store().as_ref(), &[&meta, &target]).await;
    harness
        .write_raw_revision(id(OTHER_SPACE_ID), &CEILING.to_string(), None)
        .await?;
    let without_target = space(SPACE_ID, "Meta", &[RESOURCE_ID]);
    let store = harness.store().as_ref();
    assert_same!(
        H,
        store
            .commit(commit(vec![
                update(&without_target, 0),
                SpaceChange::Delete {
                    space_id: id(OTHER_SPACE_ID),
                    expected_revision: revision(CEILING),
                },
            ]))
            .await,
        Ok(committed(&[(SPACE_ID, 1)], &[OTHER_SPACE_ID])),
        "the delete at the ceiling commits"
    );
    let store = reopened(harness).await;
    assert_same!(
        H,
        store.load_aggregate().await,
        Ok(AggregateLoad::Loaded(LoadedAggregate {
            meta_space_id: id(SPACE_ID),
            spaces: vec![stored(&without_target, 1, None)],
        })),
        "the Space at the ceiling is no longer stored"
    );
    Ok(())
}

pub async fn fails_a_stored_revision_above_the_ceiling<H: Harness>(harness: &mut H) -> Ran {
    seed(
        harness.store().as_ref(),
        &[&space(SPACE_ID, "One", &[RESOURCE_ID])],
    )
    .await;
    harness
        .write_raw_revision(id(SPACE_ID), &(CEILING + 1).to_string(), None)
        .await?;
    let loaded = harness.store().load_aggregate().await;
    assert!(is_broken(&loaded), "{loaded:?}");
    Ok(())
}

pub async fn fails_a_fast_path_commit_over_a_revision_that_is_not_canonical<H: Harness>(
    harness: &mut H,
) -> Ran {
    let first = space(SPACE_ID, "One", &[RESOURCE_ID]);
    seed(harness.store().as_ref(), &[&first]).await;
    harness.write_raw_revision(id(SPACE_ID), "01", None).await?;
    let committed = harness
        .store()
        .commit(commit(vec![update(&retitled(&first, "Changed"), 0)]))
        .await;
    assert!(is_broken(&committed), "{committed:?}");
    Ok(())
}

/// Not a port: a stored exported revision that is not canonical is broken
/// stored state, read on every path that decodes the row (Storage ST-7).
pub async fn fails_a_stored_exported_revision_that_is_not_canonical<H: Harness>(
    harness: &mut H,
) -> Ran {
    seed(
        harness.store().as_ref(),
        &[&space(SPACE_ID, "One", &[RESOURCE_ID])],
    )
    .await;
    harness
        .write_raw_revision(id(SPACE_ID), "0", Some(Some("01")))
        .await?;
    let store = harness.store().as_ref();
    let aggregate = store.load_aggregate().await;
    assert!(is_broken(&aggregate), "{aggregate:?}");
    let loaded = store.load_space(id(SPACE_ID)).await;
    assert!(is_broken(&loaded), "{loaded:?}");
    Ok(())
}
