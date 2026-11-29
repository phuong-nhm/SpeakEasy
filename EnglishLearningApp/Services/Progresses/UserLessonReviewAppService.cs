using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using EnglishLearningApp.Dtos.Progresses;
using EnglishLearningApp.Entities;
using EnglishLearningApp.Entities.Content;
using EnglishLearningApp.Entities.Progress;
using EnglishLearningApp.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Volo.Abp.Domain.Repositories;
using Volo.Abp.Users;

namespace EnglishLearningApp.AppServices.Progresses
{
    [Authorize]
    public class UserLessonReviewAppService : EnglishLearningAppAppService, IUserLessonReviewAppService
    {
        // Mốc thời gian tương ứng từng stage: 0=3h,1=1d,2=3d,3=1w,4=2w,5=1m
        private static readonly TimeSpan[] IntervalStages =
        {
            TimeSpan.FromHours(3),
            TimeSpan.FromDays(1),
            TimeSpan.FromDays(3),
            TimeSpan.FromDays(7),
            TimeSpan.FromDays(14),
            TimeSpan.FromDays(30)
        };

        private readonly IRepository<UserLessonReview, Guid> _reviewRepo;
        private readonly IRepository<Lesson, Guid> _lessonRepo;
        private readonly ICurrentUser _currentUser;

        public UserLessonReviewAppService(
            IRepository<UserLessonReview, Guid> reviewRepo,
            IRepository<Lesson, Guid> lessonRepo,
            ICurrentUser currentUser)
        {
            _reviewRepo = reviewRepo;
            _lessonRepo = lessonRepo;
            _currentUser = currentUser;
        }

        public async Task InitReviewAsync(Guid lessonId)
        {
            var userId = _currentUser.GetId();

            var reviewQueryable = await _reviewRepo.GetQueryableAsync();
            var existing = await AsyncExecuter.FirstOrDefaultAsync(
                reviewQueryable.Where(x => x.UserId == userId && x.LessonId == lessonId));

            if (existing != null)
            {
                // Đã có review cho lesson này rồi - không insert trùng, coi như no-op
                return;
            }

            await _reviewRepo.InsertAsync(new UserLessonReview
            (
                GuidGenerator.Create(),
                userId,
                lessonId
            ));
        }

        public async Task<DueReviewSummaryDto> GetDueReviewsAsync()
        {
            var userId = _currentUser.GetId();
            var now = DateTime.Now;

            var reviewQueryable = await _reviewRepo.GetQueryableAsync();
            var query = reviewQueryable.Where(x => x.UserId == userId
                                                    && x.NextReviewTime <= now
                                                    && !x.IsCompletedAllStages);

            var dueReviews = await AsyncExecuter.ToListAsync(query);

            if (!dueReviews.Any())
            {
                return new DueReviewSummaryDto { Count = 0, Items = new List<DueReviewItemDto>() };
            }

            var lessonIds = dueReviews.Select(x => x.LessonId).ToList();
            var lessonQueryable = await _lessonRepo.GetQueryableAsync();
            var lessons = await AsyncExecuter.ToListAsync(
                lessonQueryable.Where(x => lessonIds.Contains(x.Id)));
            var lessonTitles = lessons.ToDictionary(x => x.Id, x => x.Title);

            var items = dueReviews.Select(x => new DueReviewItemDto
            {
                LessonId = x.LessonId,
                LessonTitle = lessonTitles.GetValueOrDefault(x.LessonId, ""),
                NextReviewTime = x.NextReviewTime
            }).ToList();

            return new DueReviewSummaryDto { Count = items.Count, Items = items };
        }

        public async Task CompleteReviewAsync(CompleteReviewDto input)
        {
            ArgumentNullException.ThrowIfNull(input.ExpectedNextReviewTime);
            var userId = _currentUser.GetId();
            var queryable = await _reviewRepo.GetQueryableAsync();
            var query = queryable.Where(x => x.UserId == userId && x.LessonId == input.LessonId);

            var review = await AsyncExecuter.FirstAsync(query);

            // The same scheduled review can be consumed only once. A replay
            // after a lost response succeeds without advancing the next review.
            var expectedTime = input.ExpectedNextReviewTime.Value;
            if (review.NextReviewTime != expectedTime || review.IsCompletedAllStages)
            {
                return;
            }

            var nextStage = review.CurrentIntervalStage;
            var nextReviewTime = review.NextReviewTime;
            var completedAllStages = false;
            var now = DateTime.Now;

            if (input.IsCorrect)
            {
                if (nextStage + 1 >= IntervalStages.Length)
                {
                    completedAllStages = true;
                }
                else
                {
                    nextStage++;
                    nextReviewTime = now.Add(IntervalStages[nextStage]);
                }
            }
            else
            {
                nextStage = 0;
                nextReviewTime = now.Add(IntervalStages[0]);
            }

            // Compare and update in one SQL statement: two concurrent requests
            // may both read the old schedule, but only one can change it.
            await query
                .Where(x => x.Id == review.Id
                            && x.NextReviewTime == expectedTime
                            && !x.IsCompletedAllStages)
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(x => x.CurrentIntervalStage, nextStage)
                    .SetProperty(x => x.NextReviewTime, nextReviewTime)
                    .SetProperty(x => x.IsCompletedAllStages, completedAllStages)
                    .SetProperty(x => x.LastModificationTime, (DateTime?)now)
                    .SetProperty(x => x.LastModifierId, (Guid?)userId));
        }
    }
}
